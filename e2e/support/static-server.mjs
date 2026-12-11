/**
 * Petit serveur de fichiers en LECTURE SEULE pour les tests de bout en bout. Aucun fichier n'est
 * jamais écrit.
 *
 *   node e2e/support/static-server.mjs template <dossier> <origine>
 *     Le template de référence, comme un hébergement statique (`/ry-admin/` sert
 *     `ry-admin/index.html`).
 *
 *   node e2e/support/static-server.mjs back-office <dossier> <origine>
 *     Le back-office construit (dist/rysara-bo/browser), comme en production (voir README,
 *     « Déploiement ») : toute adresse qui n'est pas un fichier renvoie index.html ; `/config.json`
 *     est produit à partir des variables RY_API_URL et RY_SITE_URL (jamais le fichier du dossier) ;
 *     chaque réponse porte les en-têtes de sécurité du README, CSP comprise (origine de l'API).
 *
 * Le serveur écoute sur l'hôte et le port de l'origine (`localhost` : toutes les adresses).
 */
import { createReadStream, existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { brotliCompressSync, gzipSync } from 'node:zlib';

const [mode, folder, origin] = process.argv.slice(2);
if ((mode !== 'template' && mode !== 'back-office') || !folder || !origin) {
  console.error('Usage: node static-server.mjs template|back-office <folder> <origin>');
  process.exit(2);
}
const root = resolve(folder);
const address = new URL(origin);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

/** En-têtes du README (« En-têtes à poser par le serveur »), sans HSTS (HTTP local). */
function securityHeaders(apiOrigin, siteOrigin) {
  const csp = [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self'",
    `img-src 'self' ${apiOrigin} ${siteOrigin}`,
    `connect-src 'self' ${apiOrigin}`,
    "manifest-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
  ].join('; ');
  return {
    'x-robots-tag': 'noindex, nofollow',
    'content-security-policy': csp,
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    'cross-origin-opener-policy': 'same-origin',
    'cross-origin-resource-policy': 'same-origin',
    'x-frame-options': 'DENY',
  };
}

let backOffice = null;
if (mode === 'back-office') {
  const apiUrl = process.env.RY_API_URL;
  const siteUrl = process.env.RY_SITE_URL;
  if (!apiUrl || !siteUrl) {
    console.error('RY_API_URL and RY_SITE_URL are required in back-office mode.');
    process.exit(2);
  }
  backOffice = {
    config: JSON.stringify({ apiUrl, siteUrl }),
    headers: securityHeaders(new URL(apiUrl).origin, new URL(siteUrl).origin),
  };
}

/** Fichiers à empreinte (main-XXXX.js) : cache long ; le reste : revalidé à chaque fois. */
function cacheControl(file) {
  return /(?:^|[\\/])(?:main|styles|polyfills|chunk)-[\w-]{8}\.(?:js|css)$/.test(file)
    ? 'public, max-age=31536000, immutable'
    : 'no-cache';
}

function headersFor(file) {
  return {
    'content-type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream',
    'cache-control': backOffice ? cacheControl(file) : 'no-store',
    ...(backOffice?.headers ?? {}),
  };
}

/** Types compressés, comme le ferait l'hébergement. */
const COMPRESSIBLE = new Set(['.html', '.css', '.js', '.json', '.svg', '.txt', '.xml']);

/**
 * Back-office : fichiers compressés une fois au démarrage (brotli et gzip), comme les fichiers
 * précompressés d'un hébergement. Le template n'est pas compressé (il n'est pas mesuré).
 */
const compressed = new Map();
if (backOffice) {
  const walk = (folder) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const path = join(folder, entry.name);
      if (entry.isDirectory()) {
        walk(path);
      } else if (COMPRESSIBLE.has(extname(path).toLowerCase())) {
        const content = readFileSync(path);
        compressed.set(path, {
          br: brotliCompressSync(content),
          gzip: gzipSync(content, { level: 9 }),
        });
      }
    }
  };
  walk(root);
}

function send(request, response, status, file) {
  const headers = headersFor(file);
  const accepted = String(request.headers['accept-encoding'] ?? '');
  const versions = compressed.get(file);
  const encoding = !versions
    ? null
    : /\bbr\b/.test(accepted)
      ? 'br'
      : /\bgzip\b/.test(accepted)
        ? 'gzip'
        : null;
  if (!encoding) {
    response.writeHead(status, headers);
    createReadStream(file).pipe(response);
    return;
  }
  response.writeHead(status, { ...headers, 'content-encoding': encoding, vary: 'Accept-Encoding' });
  response.end(versions[encoding]);
}

function notFound(response) {
  response.writeHead(404, backOffice?.headers ?? {}).end();
}

const server = createServer((request, response) => {
  const url = new URL(request.url ?? '/', origin);
  if (backOffice && url.pathname === '/config.json') {
    response.writeHead(200, { ...headersFor('config.json'), 'cache-control': 'no-cache' });
    response.end(backOffice.config);
    return;
  }
  let path;
  try {
    path = normalize(join(root, decodeURIComponent(url.pathname)));
  } catch {
    notFound(response);
    return;
  }
  if (path !== root && !path.startsWith(root + sep)) {
    response.writeHead(403).end();
    return;
  }
  const isFile = existsSync(path) && statSync(path).isFile();
  if (isFile) {
    send(request, response, 200, path);
    return;
  }
  const isDirectory = existsSync(path) && statSync(path).isDirectory();
  if (backOffice) {
    // Application : une adresse sans fichier (route, lien d'e-mail) charge index.html ; un fichier
    // manquant (avec extension) reste une 404.
    if (extname(url.pathname) && !isDirectory) {
      notFound(response);
      return;
    }
    send(request, response, 200, join(root, 'index.html'));
    return;
  }
  if (isDirectory) {
    if (!url.pathname.endsWith('/')) {
      response.writeHead(301, { location: `${url.pathname}/${url.search}` }).end();
      return;
    }
    const index = join(path, 'index.html');
    if (existsSync(index)) {
      send(request, response, 200, index);
      return;
    }
  }
  notFound(response);
});

const host =
  address.hostname === 'localhost' ? undefined : address.hostname.replace(/^\[|\]$/g, '');
server.listen(Number(address.port || 80), host, () =>
  console.log(`${mode} served (read-only) on ${origin}`),
);
