/**
 * Cadence des appels limités de l'API (AUTH_THROTTLE : 5 par minute et par adresse, route par
 * route : connexion, mot de passe oublié, réinitialisation, invitation…). L'API de test n'a pas
 * de passe-droit : avant chaque appel, les tests attendent qu'il reste de la marge.
 *
 * Les heures des appels sont gardées dans un fichier (les tests peuvent changer de processus),
 * remis à zéro au lancement de l'API de test. Marge : 4 appels par fenêtre de 62 s.
 */
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { E2E, portOf } from './env';

const LIMIT = 4;
const WINDOW_MS = 62_000;

const FILE = join(tmpdir(), `rysara-bo-e2e-throttle-${portOf(E2E.apiUrl)}.json`);

type Calls = Record<string, number[]>;

function read(): Calls {
  return existsSync(FILE) ? (JSON.parse(readFileSync(FILE, 'utf8')) as Calls) : {};
}

/** Nouvelle API : aucun appel compté. */
export function resetThrottle(): void {
  rmSync(FILE, { force: true });
}

/**
 * Attend qu'un appel à la route `route` (login, forgot-password…) passe sous la limite, puis le
 * compte. À appeler juste avant l'appel (clic sur le bouton, requête).
 */
export async function throttleSlot(route: string): Promise<void> {
  for (;;) {
    const calls = read();
    const now = Date.now();
    const recent = (calls[route] ?? []).filter((time) => now - time < WINDOW_MS);
    if (recent.length < LIMIT) {
      calls[route] = [...recent, now];
      writeFileSync(FILE, JSON.stringify(calls));
      return;
    }
    const wait = WINDOW_MS - (now - Math.min(...recent)) + 50;
    await new Promise((done) => setTimeout(done, wait));
  }
}
