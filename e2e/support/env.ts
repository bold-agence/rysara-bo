/**
 * Variables des tests de bout en bout, lues dans le .env du back-office (une variable définie dans
 * le terminal l'emporte). Aucune valeur par défaut pour les adresses : si l'une manque ou est
 * invalide, Playwright refuse de démarrer et les liste toutes.
 *
 * - E2E_BO_URL : origine du back-office construit, servi par e2e/support/static-server.mjs.
 *   L'API de test reçoit ADMIN_URL = cette origine (seule origine qu'elle accepte avec cookies).
 * - E2E_API_URL : adresse de l'API de test (avec /api), lancée par les tests sur la base
 *   rysara_verif ; son port doit être libre.
 * - E2E_MAILPIT_URL : interface web de Mailpit (lecture des liens des e-mails).
 * - E2E_TEMPLATE_URL : origine du template de référence, servi en lecture seule.
 *
 * Dossiers (chemins, pas des adresses) : RYSARA_API_DIR (../rysara-api par défaut) et
 * RYSARA_TEMPLATE_DIR (../rysara-template par défaut).
 */
import { resolve } from 'node:path';

/**
 * Variables du terminal seulement, avant la lecture du .env du back-office : base de
 * l'environnement de l'API de test (PORT, API_URL… du back-office ne doivent pas la régler).
 */
export const SHELL_ENV: Readonly<NodeJS.ProcessEnv> = { ...process.env };

try {
  process.loadEnvFile();
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
    throw error;
  }
}

/** Adresse sans barre finale, ou une erreur décrite. */
function readUrl(name: string, errors: string[], withPath: boolean): string {
  const value = process.env[name]?.trim() ?? '';
  if (!value) {
    errors.push(`${name} is required`);
    return '';
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    errors.push(`${name} must be an http(s) URL`);
    return '';
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    errors.push(`${name} must be an http(s) URL`);
    return '';
  }
  if (!withPath && (url.pathname !== '/' || url.search || url.hash)) {
    errors.push(`${name} must be an origin (scheme, host and port, no path)`);
    return '';
  }
  return withPath ? value.replace(/\/+$/, '') : url.origin;
}

function readEnvironment() {
  const errors: string[] = [];
  const env = {
    boUrl: readUrl('E2E_BO_URL', errors, false),
    apiUrl: readUrl('E2E_API_URL', errors, true),
    mailpitUrl: readUrl('E2E_MAILPIT_URL', errors, true),
    templateUrl: readUrl('E2E_TEMPLATE_URL', errors, false),
    apiDir: resolve(process.env['RYSARA_API_DIR'] ?? '../rysara-api'),
    templateDir: resolve(process.env['RYSARA_TEMPLATE_DIR'] ?? '../rysara-template'),
  };
  if (errors.length > 0) {
    throw new Error(
      `Invalid end-to-end test configuration (.env or shell):\n${errors.map((e) => `  - ${e}`).join('\n')}`,
    );
  }
  return env;
}

export const E2E = readEnvironment();

/** Port d'une origine (celui par défaut du schéma s'il n'est pas écrit). */
export function portOf(origin: string): number {
  const url = new URL(origin);
  return Number(url.port || (url.protocol === 'https:' ? 443 : 80));
}

/** Origine de l'API de test (schéma, hôte, port), pour la CSP du back-office. */
export const API_ORIGIN = new URL(E2E.apiUrl).origin;

/**
 * Lien « Voir le site » pendant les tests : jamais ouvert, seulement vérifié. Domaine réservé aux
 * exemples, pour ne dépendre d'aucune adresse réelle.
 */
export const TEST_SITE_URL = 'https://www.example.com';
