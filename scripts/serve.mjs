/**
 * `npm start` : serveur de développement.
 *
 * 1. Vérifie PORT, API_URL et SITE_URL (fichier .env, ou terminal qui l'emporte), sans valeur par
 *    défaut : s'il en manque une, rien ne démarre et toutes les erreurs sont listées.
 * 2. Écrit public/config.json (non versionné).
 * 3. Lance `ng serve --port PORT` ; les arguments en plus sont transmis (`npm start -- --open`).
 *
 * Le port doit correspondre à l'origine du back-office déclarée dans rysara-api (ADMIN_URL) :
 * l'API refuse les autres origines (CORS et routes à cookie).
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { generateConfig } from './generate-config.mjs';
import {
  formatErrors,
  readEnvironment,
  validatePort,
  validateRuntimeConfig,
} from './runtime-config.mjs';
import { fileURLToPath } from 'node:url';

const env = readEnvironment();
const { port, errors: portErrors } = validatePort(env);
const { errors: configErrors } = validateRuntimeConfig(env);
const errors = [...portErrors, ...configErrors];
if (port === null || errors.length > 0) {
  console.error(formatErrors(errors));
  process.exit(1);
}

const file = generateConfig(fileURLToPath(new URL('../public', import.meta.url)));
console.log(`Runtime configuration written to ${file}`);

const ngBin = createRequire(import.meta.url).resolve('@angular/cli/bin/ng.js');
const child = spawn(
  process.execPath,
  [ngBin, 'serve', '--port', String(port), ...process.argv.slice(2)],
  { stdio: 'inherit' },
);

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => child.kill(signal));
}
child.on('exit', (code, signal) => {
  process.exit(code ?? (signal ? 1 : 0));
});
