/**
 * Captures comparées au template (/ry-admin), en 3 tailles d'écran.
 *
 * - Projets template-* (`npm run visual:reference`) : photographient le template, références.
 * - Projets bo-* (`npm run visual`) : photographient le back-office et le comparent.
 *
 * Comparés : la connexion (vide, puis avec l'erreur « identifiants faux »), et les parties de la
 * coquille communes aux deux tant que les modules ne sont pas livrés : en-tête et pied de la barre
 * latérale (ordinateur), barre du haut (téléphone, tablette), bouton des demandes masqué (absent du
 * back-office tant que le module Réservations n'est pas livré). Le pied de la barre latérale porte
 * le nom « Réception » et une adresse vide, comme le template après rechargement.
 *
 * Écrans sans équivalent dans le template (Mon compte, mot de passe oublié, réinitialisation,
 * invitation, 403, 404) : photographiés dans e2e/visual/__screenshots__/screens/ pour validation.
 * L'API est simulée (e2e/support/mock-api.ts).
 */
import { Locator, Page, expect, test } from '@playwright/test';
import { join } from 'node:path';
import { DEMO_USER, mockApi } from '../support/mock-api';
import { settle } from '../support/layout';
import { prepareTemplate } from '../support/template';
import { Source, ViewportName } from '../support/viewports';

function project(): { source: Source; viewport: ViewportName } {
  return test.info().project.metadata as { source: Source; viewport: ViewportName };
}

/** Utilisateur affiché comme le template : « Réception », sans adresse. */
const TEMPLATE_LIKE_USER = { firstName: 'Réception', lastName: '', email: '' };

const TEMPLATE_SESSION = 'rysara-admin-session';

async function openLogin(page: Page, source: Source): Promise<void> {
  if (source === 'template') {
    await prepareTemplate(page);
    await page.goto('/ry-admin/');
  } else {
    await mockApi(page, null);
    await page.goto('/login');
  }
  await expect(page.getByRole('heading', { name: 'Connexion' })).toBeVisible();
  await settle(page);
}

async function openShell(page: Page, source: Source): Promise<void> {
  if (source === 'template') {
    await prepareTemplate(page);
    await page.addInitScript((key) => sessionStorage.setItem(key, 'reception'), TEMPLATE_SESSION);
    await page.goto('/ry-admin/');
  } else {
    await mockApi(page, TEMPLATE_LIKE_USER);
    await page.goto('/account');
  }
  await expect(page.locator('.on-dark:visible').first()).toBeVisible();
  await settle(page);
}

/** Parties de la coquille à comparer, côté template et côté back-office. */
function shellParts(page: Page, source: Source) {
  const template = source === 'template';
  const aside = page.locator('aside.on-dark');
  const top = page.locator('div.on-dark').first();
  return {
    brand: template ? aside.locator(':scope > div').first() : page.locator('.side__brand'),
    foot: template ? aside.locator(':scope > div').last() : page.locator('.side__foot'),
    topBar: template ? top.locator(':scope > div').first() : page.locator('.top__bar'),
    topRight: template
      ? top.locator(':scope > div').first().locator(':scope > button').last()
      : page.locator('.top__spacer'),
  };
}

async function blur(page: Page): Promise<void> {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
}

async function compare(target: Page | Locator, name: string, mask: Locator[] = []): Promise<void> {
  await expect(target).toHaveScreenshot(name, { mask, maskColor: '#ff00ff' });
}

test('login', async ({ page }) => {
  const { source, viewport } = project();
  await openLogin(page, source);
  await compare(page, `login-${viewport}.png`);
});

test('login with wrong credentials', async ({ page }) => {
  const { source, viewport } = project();
  await openLogin(page, source);
  // Mêmes champs des deux côtés (le libellé du template englobe aussi le bouton « œil »).
  await page.locator('input[autocomplete="username"]').fill('personne@example.com');
  await page.locator('input[autocomplete="current-password"]').fill('mauvais-mot-de-passe');
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page.getByRole('alert')).toHaveText('E-mail ou mot de passe incorrect.');
  await blur(page);
  await settle(page);
  await compare(page, `login-error-${viewport}.png`);
});

test('shell', async ({ page }) => {
  const { source, viewport } = project();
  await openShell(page, source);
  const parts = shellParts(page, source);
  if (viewport === 'desktop') {
    await compare(parts.brand, 'shell-brand-desktop.png');
    await compare(parts.foot, 'shell-foot-desktop.png');
  } else {
    await compare(parts.topBar, `shell-top-${viewport}.png`, [parts.topRight]);
  }
});

test('screens without a template equivalent', async ({ page }) => {
  const { source, viewport } = project();
  test.skip(source === 'template', 'back-office only');
  const folder = join(__dirname, '__screenshots__', 'screens');
  const shoot = async (name: string) => {
    await blur(page);
    await settle(page);
    await page.screenshot({ path: join(folder, `${name}-${viewport}.png`), fullPage: true });
  };

  await mockApi(page, null);
  await page.goto('/forgot-password');
  await expect(page.getByRole('heading', { name: 'Mot de passe oublié' })).toBeVisible();
  await shoot('forgot-password');
  await page.goto('/reset-password?token=jeton-de-demonstration');
  await expect(page.getByRole('heading', { name: 'Nouveau mot de passe' })).toBeVisible();
  await shoot('reset-password');
  await page.goto('/reset-password');
  await expect(page.getByRole('heading', { name: 'Lien expiré' })).toBeVisible();
  await shoot('reset-password-expired');
  await page.route(/\/auth\/invitation\?/, (route) =>
    route.fulfill({
      contentType: 'application/json',
      headers: {
        'access-control-allow-origin': new URL(page.url()).origin,
        'access-control-allow-credentials': 'true',
      },
      body: JSON.stringify({
        firstName: 'Awa',
        lastName: 'Ndiaye',
        email: 'awa.ndiaye@example.com',
      }),
    }),
  );
  await page.goto('/accept-invitation?token=jeton-de-demonstration');
  await expect(page.getByRole('heading', { name: 'Bienvenue, Awa' })).toBeVisible();
  await shoot('accept-invitation');
  await page.goto('/login?reason=expired');
  await expect(page.locator('.notice')).toBeVisible();
  await shoot('login-expired');

  await page.unrouteAll();
  await mockApi(page, DEMO_USER);
  await page.goto('/account');
  await expect(page.getByRole('heading', { name: 'Mon compte' })).toBeVisible();
  await shoot('account');
  await page.getByRole('button', { name: 'Me déconnecter de partout' }).click();
  await shoot('account-confirm-logout');
  await page.goto('/forbidden');
  await expect(page.getByRole('heading', { name: 'Accès refusé' })).toBeVisible();
  await shoot('forbidden');
  await page.goto('/page-inconnue');
  await expect(page.getByRole('heading', { name: 'Page introuvable' })).toBeVisible();
  await shoot('not-found');
  if (viewport !== 'desktop') {
    await page.getByRole('button', { name: 'Ouvrir le menu' }).click();
    await shoot('menu-open');
  }
});
