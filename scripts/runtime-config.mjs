/**
 * Configuration d'exécution du back-office : lecture des variables et validation.
 *
 * Partagé par generate-config.mjs (écrit config.json) et serve.mjs (`npm start`).
 * Les valeurs viennent du fichier .env à la racine du projet (jamais versionné) ; une variable déjà
 * définie dans le terminal l'emporte. Aucune valeur par défaut : une variable absente ou invalide
 * est une erreur, et toutes les erreurs sont listées d'un coup.
 *
 * Les messages d'erreur sont en anglais (messages techniques, comme dans rysara-api).
 */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

/** Fichier .env du projet (à la racine, à côté de package.json). */
export const ENV_FILE = fileURLToPath(new URL('../.env', import.meta.url));

/** Rappel ajouté à la fin du message d'erreur. */
const HINT = 'Copy .env.example to .env and fill it in (or set the variables in the terminal).';

/**
 * Variables du .env, complétées par celles du terminal (qui l'emportent).
 * Sans fichier .env, seules les variables du terminal comptent.
 * @param {{ envFile?: string, environment?: NodeJS.ProcessEnv }} [options]
 * @returns {Record<string, string | undefined>}
 */
export function readEnvironment(options = {}) {
  const envFile = options.envFile ?? ENV_FILE;
  const environment = options.environment ?? process.env;
  const fromFile = existsSync(envFile) ? parseEnv(readFileSync(envFile, 'utf8')) : {};
  return { ...fromFile, ...environment };
}

/**
 * Adresse http(s) absolue, sans barre finale, sans paramètres ni ancre.
 * @param {string} name
 * @param {string | undefined} value
 * @param {string[]} errors
 * @returns {string | undefined}
 */
function readUrl(name, value, errors) {
  if (value === undefined || value.trim() === '') {
    errors.push(`${name} is required`);
    return undefined;
  }
  const trimmed = value.trim();
  let url;
  try {
    url = new URL(trimmed);
  } catch {
    errors.push(`${name} must be an absolute http(s) URL`);
    return undefined;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    errors.push(`${name} must be an absolute http(s) URL`);
    return undefined;
  }
  if (url.search !== '' || url.hash !== '' || url.username !== '' || url.password !== '') {
    errors.push(`${name} must not contain credentials, a query string or a fragment`);
    return undefined;
  }
  if (trimmed.endsWith('/')) {
    errors.push(`${name} must not end with a slash`);
    return undefined;
  }
  return trimmed;
}

/**
 * Configuration publique lue par le navigateur (config.json). Rien de secret : tout ce qui est ici
 * est visible par quiconque ouvre le back-office.
 * @typedef {{ apiUrl: string, siteUrl: string }} RuntimeConfig
 */

/**
 * Valide les variables de config.json.
 * @param {Record<string, string | undefined>} env
 * @returns {{ config: RuntimeConfig | null, errors: string[] }}
 */
export function validateRuntimeConfig(env) {
  /** @type {string[]} */
  const errors = [];
  const apiUrl = readUrl('API_URL', env['API_URL'], errors);
  const siteUrl = readUrl('SITE_URL', env['SITE_URL'], errors);
  if (errors.length > 0 || apiUrl === undefined || siteUrl === undefined) {
    return { config: null, errors };
  }
  return { config: { apiUrl, siteUrl }, errors };
}

/**
 * Port du serveur de développement (`npm start`) : entier de 1 à 65535.
 * @param {Record<string, string | undefined>} env
 * @returns {{ port: number | null, errors: string[] }}
 */
export function validatePort(env) {
  const value = env['PORT']?.trim();
  if (value === undefined || value === '') {
    return { port: null, errors: ['PORT is required'] };
  }
  const port = Number(value);
  if (!/^\d+$/.test(value) || port < 1 || port > 65535) {
    return { port: null, errors: ['PORT must be an integer between 1 and 65535'] };
  }
  return { port, errors: [] };
}

/**
 * Message unique listant toutes les erreurs.
 * @param {string[]} errors
 * @returns {string}
 */
export function formatErrors(errors) {
  return `Invalid environment: ${errors.join('; ')}. ${HINT}`;
}
