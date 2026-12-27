/**
 * Session : plusieurs onglets (connexion et déconnexion partagées, rafraîchissements l'un après
 * l'autre grâce à navigator.locks), « Me déconnecter de partout », jeton d'accès expiré côté API
 * (renouvelé puis requête rejouée), fin absolue de la session (8 h).
 * L'API de test émet des jetons d'accès de 45 s (e2e/support/test-api.ts).
 */
import { Response } from '@playwright/test';
import {
  SUPERADMIN,
  loginAs,
  refreshCookie,
  submitLogin,
  superadminPassword,
} from '../support/auth';
import { E2E } from '../support/env';
import { expect, test } from '../support/fixtures';
import { VIEWPORTS } from '../support/viewports';

const EXPIRED_NOTICE = 'Votre session a expiré. Reconnectez-vous pour continuer.';

test('two tabs share the session: sign-in, simultaneous reloads, sign-out', async ({
  page,
  context,
}) => {
  const other = await context.newPage();
  await other.goto('/login');
  await page.goto('/login');
  await submitLogin(page, SUPERADMIN.email, superadminPassword());
  await expect(page).toHaveURL(/\/dashboard$/);
  // L'autre onglet, resté sur la connexion, entre aussi (BroadcastChannel).
  await expect(other).toHaveURL(/\/dashboard$/);
  await expect(other.getByRole('heading', { name: 'Bonjour' })).toBeVisible();

  // Deux rechargements en même temps : les rafraîchissements passent l'un après l'autre
  // (navigator.locks), chacun avec le cookie que l'autre vient de renouveler.
  const refreshes: { start: number; end: number; response: Response }[] = [];
  const started = new Map<object, number>();
  context.on('request', (request) => {
    if (request.url().endsWith('/auth/refresh')) {
      started.set(request, Date.now());
    }
  });
  context.on('response', (response) => {
    if (response.url().endsWith('/auth/refresh')) {
      refreshes.push({ start: started.get(response.request()) ?? 0, end: Date.now(), response });
    }
  });
  await Promise.all([page.reload(), other.reload()]);
  // Les deux onglets restent sur le tableau de bord, page d'accueil du superadmin.
  await expect(page.getByRole('heading', { name: 'Bonjour' })).toBeVisible();
  await expect(other.getByRole('heading', { name: 'Bonjour' })).toBeVisible();
  expect(refreshes).toHaveLength(2);
  const [first, second] = refreshes.sort((a, b) => a.start - b.start);
  expect(first!.response.status()).toBe(200);
  expect(second!.response.status()).toBe(200);
  expect(second!.start, 'second refresh waits for the first').toBeGreaterThanOrEqual(
    first!.end - 5,
  );
  // Chacun a reçu un nouveau cookie : le second a bien présenté le cookie déjà renouvelé.
  expect(await first!.response.headerValue('set-cookie')).toContain('rysara_refresh=');
  expect(await second!.response.headerValue('set-cookie')).toContain('rysara_refresh=');

  // Déconnexion dans un onglet : l'autre revient à la connexion sans rechargement.
  await page.getByRole('button', { name: 'Déconnexion' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(other).toHaveURL(/\/login$/);
  await expect(other.locator('.toast')).toHaveText('Déconnexion effectuée.');
});

test('« Me déconnecter de partout » closes the sessions of the other devices', async ({
  page,
  browser,
  watch,
}) => {
  await loginAs(page, SUPERADMIN.email, superadminPassword());
  await page.goto('/forbidden');
  await expect(page.getByRole('heading', { name: 'Accès refusé' })).toBeVisible();

  const device = await browser.newContext({
    baseURL: E2E.boUrl,
    viewport: VIEWPORTS.desktop,
    locale: 'fr-FR',
  });
  await watch(device);
  const devicePage = await device.newPage();
  await loginAs(devicePage, SUPERADMIN.email, superadminPassword());
  await devicePage.getByRole('link', { name: 'Mon compte' }).click();
  await devicePage.getByRole('button', { name: 'Me déconnecter de partout' }).click();
  await expect(devicePage.getByText('Vous déconnecter de tous vos appareils ?')).toBeVisible();
  await devicePage.getByRole('button', { name: 'Annuler' }).click();
  await devicePage.getByRole('button', { name: 'Me déconnecter de partout' }).click();
  await devicePage.getByRole('button', { name: 'Oui, partout' }).click();
  await expect(devicePage).toHaveURL(/\/login$/);
  await expect(devicePage.locator('.toast')).toHaveText(
    'Déconnexion effectuée sur tous vos appareils.',
  );
  expect(await refreshCookie(device)).toBeUndefined();
  await device.close();

  // Premier appareil : son prochain appel à l'API est refusé, retour à la connexion.
  await page.getByRole('link', { name: 'Mon compte' }).click();
  await expect(page).toHaveURL(/\/login(\?returnUrl=%2Faccount)?$/);
  await expect(page.locator('.notice')).toHaveText(EXPIRED_NOTICE);
});

test('an access token expired on the API side is renewed, then the request replayed', async ({
  page,
}) => {
  await page.goto('/account');
  const loginResponse = page.waitForResponse((response) => response.url().endsWith('/auth/login'));
  await submitLogin(page, SUPERADMIN.email, superadminPassword());
  const { accessToken: firstToken } = (await (await loginResponse).json()) as {
    accessToken: string;
  };
  await expect(page).toHaveURL(/\/account$/);

  // Le premier jeton (45 s) a expiré pour l'API.
  await page.waitForTimeout(47_000);

  // Au rechargement, le profil part avec ce vieux jeton (une seule fois) : l'API répond
  // TOKEN_EXPIRED, le back-office rafraîchit et rejoue la requête.
  let replaced = false;
  await page.route(/\/auth\/me$/, (route) => {
    if (replaced) {
      return route.continue();
    }
    replaced = true;
    return route.continue({
      headers: { ...route.request().headers(), authorization: `Bearer ${firstToken}` },
    });
  });
  const calls: string[] = [];
  page.on('response', (response) => {
    const url = response.url();
    if (!url.endsWith('/auth/me') && !url.endsWith('/auth/refresh')) {
      return;
    }
    const label = `${url.endsWith('/auth/me') ? 'me' : 'refresh'} ${response.status()}`;
    const index = calls.push(label) - 1;
    if (response.status() === 401) {
      void response
        .json()
        .then((body: { code: string }) => (calls[index] = `${label} ${body.code}`));
    }
  });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Mon compte' })).toBeVisible();
  await expect
    .poll(() => calls)
    .toEqual(['refresh 200', 'me 401 TOKEN_EXPIRED', 'refresh 200', 'me 200']);
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.locator('.notice')).toHaveCount(0);
});

test('the session ends at its absolute expiry (8 h) with a notice', async ({ page }) => {
  await page.clock.install();
  await loginAs(page, SUPERADMIN.email, superadminPassword());
  await page.getByRole('link', { name: 'Mon compte' }).click();
  await expect(page).toHaveURL(/\/account$/);
  await page.clock.fastForward('08:00:05');
  await expect(page).toHaveURL(/\/login\?returnUrl=%2Faccount$/);
  await expect(page.locator('.notice')).toHaveText(EXPIRED_NOTICE);
  await expect(page).toHaveTitle('Connexion · Back-office Rysara');
});
