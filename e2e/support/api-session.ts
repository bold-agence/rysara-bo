/**
 * Session ouverte directement auprès de l'API de test, pour préparer ou vérifier des données sans
 * passer par l'écran (changer des permissions, lire une fiche). Une seule connexion (limitée à 5
 * par minute) ; le jeton d'accès (45 s sur l'API de test) est ensuite renouvelé avec le cookie de
 * rafraîchissement, comme le ferait le navigateur.
 */
import { expect } from '@playwright/test';
import { REFRESH_COOKIE } from './auth';
import { E2E } from './env';
import { throttleSlot } from './throttle';

export class ApiSession {
  private cookie: string | null = null;
  private accessToken: string | null = null;
  private expiresAt = 0;

  constructor(
    private readonly email: string,
    private readonly password: string,
  ) {}

  /** Requête authentifiée vers l'API (chemin sans /api, ex. /admin/users). */
  async request(method: string, path: string, body?: unknown): Promise<Response> {
    const token = await this.token();
    return fetch(`${E2E.apiUrl}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  /** Réponse JSON d'une requête qui doit réussir. */
  async json<T>(method: string, path: string, body?: unknown): Promise<T> {
    const response = await this.request(method, path, body);
    expect(response.ok, `${method} ${path}: ${await response.clone().text()}`).toBe(true);
    return (await response.json()) as T;
  }

  private async token(): Promise<string> {
    if (!this.accessToken) {
      await throttleSlot('login');
      await this.read(
        await fetch(`${E2E.apiUrl}/auth/login`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ email: this.email, password: this.password }),
        }),
        'login',
      );
    } else if (Date.now() > this.expiresAt - 10_000) {
      await this.read(
        await fetch(`${E2E.apiUrl}/auth/refresh`, {
          method: 'POST',
          headers: { cookie: this.cookie ?? '', origin: E2E.boUrl },
        }),
        'refresh',
      );
    }
    return this.accessToken!;
  }

  private async read(response: Response, step: string): Promise<void> {
    expect(response.status, `${step} of ${this.email}`).toBe(200);
    const { accessToken, expiresIn } = (await response.json()) as {
      accessToken: string;
      expiresIn: number;
    };
    this.accessToken = accessToken;
    this.expiresAt = Date.now() + expiresIn * 1000;
    const cookie = response.headers
      .getSetCookie()
      .find((value) => value.startsWith(`${REFRESH_COOKIE}=`));
    if (cookie) {
      this.cookie = cookie.split(';')[0] ?? null;
    }
  }
}
