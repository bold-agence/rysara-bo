/**
 * Crée ou supprime la base temporaire des tests de bout en bout.
 *
 *   node <ce fichier> create   → supprime rysara_verif si elle existe, puis la recrée (vide)
 *   node <ce fichier> drop     → supprime rysara_verif
 *
 * Lancé avec le dossier de rysara-api comme dossier courant : la connexion utilise le .env de
 * l'API (DB_HOST, DB_PORT, DB_USERNAME, DB_PASSWORD), lu par ce processus seulement et jamais
 * affiché, et le pilote `pg` de l'API. La base visée est DB_NAME, qui doit valoir rysara_verif :
 * toute autre base est refusée (la base de travail rysara n'est jamais touchée).
 */
import { createRequire } from 'node:module';
import { join } from 'node:path';

export const VERIF_DATABASE = 'rysara_verif';

const action = process.argv[2];
if (action !== 'create' && action !== 'drop') {
  console.error('Usage: node verif-database.mjs create|drop');
  process.exit(2);
}

try {
  process.loadEnvFile();
} catch {
  // Pas de .env : seules les variables du terminal comptent.
}

const name = process.env.DB_NAME;
if (name !== VERIF_DATABASE) {
  console.error(`Refused: DB_NAME must be "${VERIF_DATABASE}".`);
  process.exit(1);
}

const { Client } = createRequire(join(process.cwd(), 'package.json'))('pg');
const client = new Client({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT),
  user: process.env.DB_USERNAME,
  password: process.env.DB_PASSWORD,
  // Base d'administration : on ne peut pas supprimer la base à laquelle on est connecté.
  database: 'postgres',
});

try {
  await client.connect();
  await client.query(`DROP DATABASE IF EXISTS ${VERIF_DATABASE} WITH (FORCE)`);
  if (action === 'create') {
    await client.query(`CREATE DATABASE ${VERIF_DATABASE}`);
  }
  console.log(`Database ${VERIF_DATABASE} ${action === 'create' ? 'created' : 'dropped'}.`);
} catch (error) {
  console.error(`Database ${action} failed: ${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => undefined);
}
