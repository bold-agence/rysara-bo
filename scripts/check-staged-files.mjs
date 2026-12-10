/**
 * Contrôle lancé par le hook pre-commit (.husky/pre-commit).
 *
 * Refuse le commit si un fichier d'environnement est indexé : `.env` ou `.env.*`, dans n'importe
 * quel dossier (même ajouté de force avec `git add -f`). Seul `.env.example` est permis : il ne
 * contient que des valeurs fictives.
 *
 * La recherche de secrets dans le contenu des fichiers est faite ensuite par secretlint
 * (via lint-staged, voir .lintstagedrc.json).
 */
import { execFileSync } from 'node:child_process';
import { basename } from 'node:path';

/** Fichiers ajoutés, copiés, modifiés ou renommés dans l'index (les suppressions sont permises). */
const stagedFiles = execFileSync(
  'git',
  ['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z'],
  { encoding: 'utf8' },
)
  .split('\0')
  .filter(Boolean);

/** `.env`, `.env.local`, `.env.production`… mais pas `.env.example`. */
const isEnvFile = (path) => {
  const name = basename(path);
  return /^\.env(\..+)?$/.test(name) && name !== '.env.example';
};

const envFiles = stagedFiles.filter(isEnvFile);

if (envFiles.length > 0) {
  console.error('Commit refused: environment files must never be committed.');
  for (const file of envFiles) {
    console.error(`  - ${file}`);
  }
  console.error('Unstage them with: git restore --staged <file>');
  console.error('Only .env.example (fake values) may be committed.');
  process.exit(1);
}
