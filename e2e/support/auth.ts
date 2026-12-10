/**
 * Connexion et comptes pour les tests de bout en bout, sur l'API de test (base rysara_verif).
 * Chaque appel limité par l'API passe d'abord par throttleSlot (5 par minute).
 */
import { BrowserContext, Page, expect } from '@playwright/test';
import { E2E } from './env';
import { SUPERADMIN, SUPERADMIN_PASSWORD_VARIABLE } from './test-api';
import { throttleSlot } from './throttle';

export { SUPERADMIN };

export const REFRESH_COOKIE = 'rysara_refresh';

/** Mot de passe du superadmin, tiré au hasard au lancement de l'API de test. */
export function superadminPassword(): string {
  const password = process.env[SUPERADMIN_PASSWORD_VARIABLE];
  if (!password) {
    throw new Error('The test API was not started (globalSetup).');
  }
  return password;
}

/** Adresse unique en @example.com (domaine réservé aux exemples). */
export function uniqueEmail(prefix: string): string {
  const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  return `${prefix}.${suffix}@example.com`;
}

/** Mot de passe de test, tiré au hasard (jamais écrit dans le dépôt). */
export function randomPassword(): string {
  return `Ry-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
}

/** Remplit et envoie le formulaire de connexion (la page doit être sur /login). */
export async function submitLogin(
  page: Page,
  email: string,
  password: string,
  options: { rememberMe?: boolean } = {},
): Promise<void> {
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Mot de passe', { exact: true }).fill(password);
  if (options.rememberMe) {
    await page.getByLabel('Rester connecté').check();
  }
  await throttleSlot('login');
  await page.getByRole('button', { name: 'Se connecter' }).click();
}

/** Connexion complète depuis /login, jusqu'à l'arrivée dans le back-office. */
export async function loginAs(
  page: Page,
  email: string,
  password: string,
  options: { rememberMe?: boolean } = {},
): Promise<void> {
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Connexion' })).toBeVisible();
  await submitLogin(page, email, password, options);
  // La coquille du back-office (la page de connexion a aussi un <main>).
  await expect(page.locator('.shell')).toBeVisible();
}

/** Cookie du jeton de rafraîchissement du contexte, s'il existe. */
export async function refreshCookie(context: BrowserContext) {
  return (await context.cookies()).find((cookie) => cookie.name === REFRESH_COOKIE);
}

/** Jeton d'accès du superadmin, obtenu directement auprès de l'API (préparation des données). */
export async function superadminAccessToken(): Promise<string> {
  await throttleSlot('login');
  const response = await fetch(`${E2E.apiUrl}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: SUPERADMIN.email, password: superadminPassword() }),
  });
  expect(response.status, 'superadmin login').toBe(200);
  return ((await response.json()) as { accessToken: string }).accessToken;
}

export interface Invitee {
  readonly firstName: string;
  readonly lastName: string;
  readonly email: string;
  readonly permissions: readonly string[];
}

/** Invitation envoyée par le superadmin (e-mail reçu dans Mailpit). */
export async function invite(accessToken: string, invitee: Invitee): Promise<void> {
  await throttleSlot('invitations');
  const response = await fetch(`${E2E.apiUrl}/admin/users/invitations`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${accessToken}` },
    body: JSON.stringify(invitee),
  });
  expect(response.status, `invitation: ${await response.clone().text()}`).toBe(201);
}
