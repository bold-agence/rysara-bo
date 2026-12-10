/**
 * API de test des e2e (globalSetup de playwright.config.ts) : rysara-api, déjà construite (dist/),
 * lancée sur la base temporaire rysara_verif, puis arrêtée et la base supprimée à la fin.
 *
 * 1. rysara_verif est (re)créée vide (e2e/support/verif-database.mjs : aucune autre base acceptée).
 * 2. Migrations, puis seed avec un superadmin en @example.com et un mot de passe tiré au hasard,
 *    transmis aux tests par process.env seulement (jamais écrit sur disque ni affiché).
 * 3. `node dist/main` avec les réglages des tests, par-dessus le .env de l'API (que seul ce
 *    processus lit) : base rysara_verif, port d'E2E_API_URL, ADMIN_URL = E2E_BO_URL (l'origine du
 *    back-office des tests), jeton d'accès court (45 s, pour passer par son renouvellement).
 * 4. Vérification qu'ADMIN_URL correspond : l'API accepte l'origine E2E_BO_URL avec cookies (CORS).
 *
 * Garde-fous : le port de l'API de test doit être libre (sinon les tests parleraient à une autre
 * API, peut-être branchée sur la base de travail) ; l'API arrêtée, rysara_verif est supprimée même
 * si des tests ont échoué. Un arrêt brutal la laisse : le lancement suivant la recrée.
 */
import { ChildProcess, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { appendFileSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import { E2E, SHELL_ENV, portOf } from './env';
import { resetThrottle } from './throttle';

/** Journal de l'API de test (dossier temporaire du système, jamais dans le dépôt). */
const API_LOG = join(tmpdir(), `rysara-bo-e2e-api-${portOf(E2E.apiUrl)}.log`);

export const VERIF_DATABASE = 'rysara_verif';

/** Superadmin créé par le seed (données de test). */
export const SUPERADMIN = {
  email: 'superadmin.e2e@example.com',
  firstName: 'Claire',
  lastName: 'Martin',
} as const;

/** Variable qui transmet le mot de passe du superadmin aux tests (process.env des workers). */
export const SUPERADMIN_PASSWORD_VARIABLE = 'E2E_SUPERADMIN_PASSWORD';

const DATABASE_SCRIPT = resolve(__dirname, 'verif-database.mjs');
const START_TIMEOUT_MS = 60_000;

/** Environnement de l'API (et de ses outils) : terminal + réglages des tests, sans le .env du BO. */
function apiEnvironment(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  return {
    ...SHELL_ENV,
    DB_NAME: VERIF_DATABASE,
    NODE_ENV: 'development',
    ...extra,
  };
}

/** Lance une commande Node dans le dossier de l'API ; rejette avec la fin de sa sortie d'erreur. */
function runNode(args: string[], env: NodeJS.ProcessEnv, label: string): Promise<void> {
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, args, { cwd: E2E.apiDir, env, stdio: 'pipe' });
    let output = '';
    const keep = (chunk: Buffer) => (output = (output + chunk.toString()).slice(-4000));
    child.stdout.on('data', keep);
    child.stderr.on('data', keep);
    child.on('error', fail);
    child.on('exit', (code) =>
      code === 0 ? done() : fail(new Error(`${label} failed (exit ${code}):\n${output}`)),
    );
  });
}

function verifDatabase(action: 'create' | 'drop'): Promise<void> {
  return runNode([DATABASE_SCRIPT, action], apiEnvironment(), `Database ${action}`);
}

/** Vrai si personne n'écoute sur le port (IPv4 et IPv6). */
async function portIsFree(port: number): Promise<boolean> {
  const tryListen = (host: string) =>
    new Promise<boolean>((done) => {
      const server = createServer();
      server.once('error', (error: NodeJS.ErrnoException) =>
        done(error.code === 'EADDRNOTAVAIL' || error.code === 'EAFNOSUPPORT'),
      );
      server.listen({ port, host, exclusive: true }, () => server.close(() => done(true)));
    });
  return (await tryListen('127.0.0.1')) && (await tryListen('::1')) && (await tryListen('::'));
}

async function answers(url: string): Promise<boolean> {
  try {
    await fetch(url, { signal: AbortSignal.timeout(1500) });
    return true;
  } catch {
    return false;
  }
}

async function waitForHealth(child: ChildProcess, output: () => string): Promise<void> {
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`Test API exited (code ${child.exitCode}):\n${output()}`);
    }
    try {
      const response = await fetch(`${E2E.apiUrl}/health`, { signal: AbortSignal.timeout(2000) });
      if (response.ok) {
        return;
      }
    } catch {
      // Pas encore prête.
    }
    await new Promise((wait) => setTimeout(wait, 300));
  }
  throw new Error(`Test API not ready after ${START_TIMEOUT_MS / 1000} s:\n${output()}`);
}

/** L'API accepte-t-elle l'origine du back-office des tests avec cookies ? (ADMIN_URL) */
async function checkAdminOrigin(): Promise<void> {
  const response = await fetch(`${E2E.apiUrl}/auth/login`, {
    method: 'OPTIONS',
    headers: {
      Origin: E2E.boUrl,
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'content-type',
    },
  });
  const origin = response.headers.get('access-control-allow-origin');
  const credentials = response.headers.get('access-control-allow-credentials');
  if (origin !== E2E.boUrl || credentials !== 'true') {
    throw new Error(
      `Test API ADMIN_URL does not match E2E_BO_URL (${E2E.boUrl}): ` +
        `allow-origin=${origin ?? 'none'}, allow-credentials=${credentials ?? 'none'}.`,
    );
  }
}

function stop(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null) {
    return Promise.resolve();
  }
  return new Promise((done) => {
    child.once('exit', () => done());
    child.kill();
  });
}

/** globalSetup : renvoie la fonction d'arrêt (globalTeardown). */
export default async function startTestApi(): Promise<() => Promise<void>> {
  if (!existsSync(join(E2E.apiDir, 'dist', 'main.js'))) {
    throw new Error(`rysara-api is not built: ${join(E2E.apiDir, 'dist', 'main.js')} is missing.`);
  }
  const port = portOf(E2E.apiUrl);
  if ((await answers(`${E2E.apiUrl}/health`)) || !(await portIsFree(port))) {
    throw new Error(
      `Port ${port} of E2E_API_URL is already in use: the test API must be the only one there ` +
        '(another API may be connected to the working database).',
    );
  }

  await verifDatabase('create');
  let child: ChildProcess | null = null;
  try {
    await runNode(
      ['node_modules/typeorm/cli.js', '-d', 'dist/database/data-source.js', 'migration:run'],
      apiEnvironment(),
      'Migrations',
    );
    const password = randomBytes(18).toString('base64url');
    await runNode(
      ['dist/database/seeds/seed.js'],
      apiEnvironment({
        SUPERADMIN_EMAIL: SUPERADMIN.email,
        SUPERADMIN_PASSWORD: password,
        SUPERADMIN_FIRST_NAME: SUPERADMIN.firstName,
        SUPERADMIN_LAST_NAME: SUPERADMIN.lastName,
      }),
      'Seed',
    );
    process.env[SUPERADMIN_PASSWORD_VARIABLE] = password;

    let output = '';
    const started = spawn(process.execPath, ['dist/main'], {
      cwd: E2E.apiDir,
      env: apiEnvironment({
        PORT: String(port),
        ADMIN_URL: E2E.boUrl,
        COOKIE_SAME_SITE: 'strict',
        ACCESS_TOKEN_EXPIRES_IN: '45s',
      }),
      stdio: 'pipe',
    });
    child = started;
    // Journal complet de l'API, hors du dépôt, pour comprendre un test en échec.
    writeFileSync(API_LOG, '');
    const keep = (chunk: Buffer) => {
      appendFileSync(API_LOG, chunk);
      output = (output + chunk.toString()).slice(-4000);
    };
    started.stdout?.on('data', keep);
    started.stderr?.on('data', keep);
    await waitForHealth(started, () => output);
    await checkAdminOrigin();
    resetThrottle();
    console.log(
      `Test API ready on database ${VERIF_DATABASE}; ADMIN_URL = ${E2E.boUrl} (CORS with credentials checked).`,
    );
  } catch (error) {
    if (child) {
      await stop(child);
    }
    await verifDatabase('drop');
    throw error;
  }

  const running = child;
  return async () => {
    await stop(running);
    await verifDatabase('drop');
    console.log(`Test API stopped; database ${VERIF_DATABASE} dropped. API log: ${API_LOG}`);
  };
}
