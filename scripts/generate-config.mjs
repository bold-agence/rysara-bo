/**
 * Écrit config.json, lu par le back-office au démarrage (adresse de l'API, adresse du site).
 *
 *   node scripts/generate-config.mjs                 → public/config.json (développement)
 *   node scripts/generate-config.mjs --out <dossier> → <dossier>/config.json (déploiement,
 *                                                      ex. dist/rysara-bo/browser)
 *
 * Le build ne contient aucune adresse : le même build sert partout, seul config.json change.
 * S'il manque une variable ou si une valeur est invalide, rien n'est écrit et le script s'arrête
 * avec le code 1 en listant toutes les erreurs.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatErrors, readEnvironment, validateRuntimeConfig } from './runtime-config.mjs';

/** Dossier par défaut : public/, servi par `ng serve` et copié dans le build. */
const DEFAULT_OUT_DIR = fileURLToPath(new URL('../public', import.meta.url));

/**
 * Lit `--out <dossier>` dans les arguments.
 * @param {string[]} args
 * @returns {string}
 */
function outDirFrom(args) {
  const index = args.indexOf('--out');
  if (index === -1) {
    return DEFAULT_OUT_DIR;
  }
  const value = args[index + 1];
  if (value === undefined || value.startsWith('--')) {
    console.error('Missing directory after --out.');
    process.exit(1);
  }
  return resolve(value);
}

/**
 * Valide les variables et écrit config.json dans `outDir`. Renvoie le chemin écrit.
 * @param {string} outDir
 * @returns {string}
 */
export function generateConfig(outDir) {
  const { config, errors } = validateRuntimeConfig(readEnvironment());
  if (!config) {
    console.error(formatErrors(errors));
    process.exit(1);
  }
  mkdirSync(outDir, { recursive: true });
  const file = join(outDir, 'config.json');
  writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`);
  return file;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const file = generateConfig(outDirFrom(process.argv.slice(2)));
  console.log(`Runtime configuration written to ${file}`);
}
