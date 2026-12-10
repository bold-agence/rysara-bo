/**
 * Cherche ce qui ne doit jamais être écrit en dur dans le dépôt : adresses de serveur, domaines,
 * ports et adresses e-mail réelles. Tout cela vient du .env (voir README, « Configuration »).
 *
 *   node scripts/check-hardcoded.mjs           → fichiers suivis et nouveaux fichiers non ignorés
 *   node scripts/check-hardcoded.mjs --staged  → contenu indexé (hook pre-commit)
 *
 * Refusé :
 * - une adresse http(s) dont l'hôte n'est pas example.com (ou un de ses sous-domaines), sauf
 *   l'espace de noms XML du W3C (attribut xmlns des SVG) ;
 * - un port accolé à localhost, 127.0.0.1, 0.0.0.0 ou [::1] ;
 * - une adresse e-mail qui n'est pas en @example.com (données de test inventées).
 *
 * Non lus : les fichiers générés ou binaires, et les licences de tiers (OFL-*.txt, LICENSE*.txt),
 * gardées mot pour mot comme elles l'exigent (adresses publiques de leurs auteurs).
 *
 * Les secrets (clés, jetons, mots de passe) sont cherchés à part par secretlint.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Fichiers ignorés : générés, ou binaires. */
const SKIPPED_FILES = new Set(['package-lock.json']);
const BINARY_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.avif',
  '.ico',
  '.pdf',
  '.woff',
  '.woff2',
  '.ttf',
]);

/** Licences de tiers, copiées sans modification (polices). */
const LICENSE_FILE = /^(?:OFL|LICENSE)(?:[-.][\w.-]+)?\.txt$/i;

/** Hôtes permis dans une adresse : le domaine réservé aux exemples, et l'espace de noms SVG. */
const ALLOWED_URL_HOSTS = ['www.w3.org'];
const EXAMPLE_DOMAIN = 'example.com';

const URL_PATTERN = /\bhttps?:\/\/([^\s/:?#'"`<>)\]}]+)/gi;
const PORT_PATTERN = /(?:\blocalhost|\b127\.0\.0\.1|\b0\.0\.0\.0|\[::1\])\s*:\s*\d{2,5}\b/gi;
const EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@((?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,})\b/g;

/**
 * Vrai pour example.com et ses sous-domaines.
 * @param {string} host
 */
function isExampleDomain(host) {
  const name = host.toLowerCase();
  return name === EXAMPLE_DOMAIN || name.endsWith(`.${EXAMPLE_DOMAIN}`);
}

/**
 * Problèmes trouvés dans un texte, avec leur numéro de ligne.
 * @param {string} text
 * @returns {{ line: number, reason: string }[]}
 */
export function findHardcoded(text) {
  /** @type {{ line: number, reason: string }[]} */
  const problems = [];
  text.split(/\r?\n/).forEach((content, index) => {
    const line = index + 1;
    for (const match of content.matchAll(URL_PATTERN)) {
      const host = match[1] ?? '';
      if (!isExampleDomain(host) && !ALLOWED_URL_HOSTS.includes(host.toLowerCase())) {
        problems.push({ line, reason: `hard-coded URL host "${host}"` });
      }
    }
    for (const match of content.matchAll(PORT_PATTERN)) {
      problems.push({ line, reason: `hard-coded host and port "${match[0]}"` });
    }
    for (const match of content.matchAll(EMAIL_PATTERN)) {
      if (!isExampleDomain(match[1] ?? '')) {
        problems.push({ line, reason: `e-mail address outside @${EXAMPLE_DOMAIN} "${match[0]}"` });
      }
    }
  });
  return problems;
}

/**
 * Fichier à lire (texte, non généré, pas une licence de tiers).
 * @param {string} file
 */
export function isChecked(file) {
  const name = file.split('/').pop() ?? file;
  return (
    !SKIPPED_FILES.has(name) &&
    !BINARY_EXTENSIONS.has(extname(name).toLowerCase()) &&
    !LICENSE_FILE.test(name)
  );
}

/**
 * @param {string[]} args
 * @returns {{ file: string, read: () => string }[]}
 */
function filesToCheck(args) {
  const git = (/** @type {string[]} */ gitArgs) =>
    execFileSync('git', gitArgs, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (args.includes('--staged')) {
    return git(['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z'])
      .split('\0')
      .filter((file) => file && isChecked(file))
      .map((file) => ({ file, read: () => git(['show', `:${file}`]) }));
  }
  return git(['ls-files', '-z', '--cached', '--others', '--exclude-standard'])
    .split('\0')
    .filter((file) => file && isChecked(file) && existsSync(file))
    .map((file) => ({ file, read: () => readFileSync(file, 'utf8') }));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let count = 0;
  for (const { file, read } of filesToCheck(process.argv.slice(2))) {
    for (const { line, reason } of findHardcoded(read())) {
      console.error(`${file}:${line}: ${reason}`);
      count++;
    }
  }
  if (count > 0) {
    console.error(
      `\n${count} problem(s) found. Addresses, domains and ports come from .env; ` +
        `test data uses @${EXAMPLE_DOMAIN}.`,
    );
    process.exit(1);
  }
  console.log('No hard-coded address, domain, port or e-mail found.');
}
