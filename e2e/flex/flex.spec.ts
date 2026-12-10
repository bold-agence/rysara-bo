/**
 * Flexibilité : le back-office s'adapte à toutes les largeurs d'écran (exigence permanente).
 *
 * - Balayage de 320 à 1920 px tous les 40 px, plus 2560 px, sur chaque page et chaque état utile
 *   (erreurs affichées, menu du téléphone ouvert, confirmation ouverte) : aucun élément ni texte ne
 *   sort de l'écran, aucune barre de défilement horizontale.
 * - Saisies et noms longs (adresse sans espace à couper).
 * - Téléphones et tablettes en paysage ; zoom 200 % (fenêtre de 1280 px vue comme 640 px, densité
 *   de pixels 2).
 *
 * L'API est simulée (e2e/support/mock-api.ts). Lancement : `npm run flex`.
 */
import { Page, expect, test } from '@playwright/test';
import { LANDSCAPES, overflowingElements, settle, sweep } from '../support/layout';
import { MockUser, mockApi } from '../support/mock-api';

/** Personne aux noms très longs (inventée). */
const LONG_USER: MockUser = {
  firstName: 'Marie-Charlotte-Évangéline',
  lastName: 'de La Tour-Ndiaye-Diallo-Sarr',
  email: 'marie-charlotte.evangeline.de-la-tour-ndiaye@sous-domaine.example.com',
  isSuperadmin: false,
  permissions: [
    'dashboard.view',
    'reservations.view',
    'reservations.manage',
    'availability.view',
    'availability.edit',
    'accommodations.content',
    'accommodations.pricing',
    'accommodations.visibility',
    'extras.manage',
    'messages.read',
    'messages.reply',
    'settings.manage',
  ],
};

const LONG_EMAIL = LONG_USER.email;

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path, { waitUntil: 'load' });
  await settle(page);
}

test('public pages, from 320 to 2560 px', async ({ page }) => {
  await mockApi(page, null);
  await page.route(/\/auth\/invitation\?/, (route) =>
    route.fulfill({
      contentType: 'application/json',
      headers: {
        'access-control-allow-origin': new URL(page.url()).origin,
        'access-control-allow-credentials': 'true',
      },
      body: JSON.stringify({
        firstName: LONG_USER.firstName,
        lastName: LONG_USER.lastName,
        email: LONG_EMAIL,
      }),
    }),
  );
  const problems: string[] = [];

  await open(page, '/login?reason=expired');
  problems.push(...(await sweep(page, 'connexion (session expirée)')));
  await page.getByLabel('E-mail').fill(LONG_EMAIL);
  await page.getByLabel('Mot de passe', { exact: true }).fill('x'.repeat(60));
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  problems.push(...(await sweep(page, 'connexion (erreur)')));

  await open(page, '/forgot-password');
  await page.getByLabel('E-mail').fill(LONG_EMAIL);
  problems.push(...(await sweep(page, 'mot de passe oublié')));

  await open(page, '/reset-password?token=jeton-de-demonstration');
  await page.getByLabel('Nouveau mot de passe').fill('court');
  await page.getByLabel('Confirmation').fill('court');
  await page.getByRole('button', { name: 'Enregistrer le mot de passe' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  problems.push(...(await sweep(page, 'réinitialisation (erreur)')));

  await open(page, '/reset-password');
  problems.push(...(await sweep(page, 'lien expiré')));

  await page.goto('about:blank');
  await open(page, '/accept-invitation?token=jeton-de-demonstration');
  await expect(page.getByRole('heading', { name: /^Bienvenue/ })).toBeVisible();
  problems.push(...(await sweep(page, 'invitation')));

  await open(page, '/accept-invitation?token=%3C%3E');
  problems.push(...(await sweep(page, 'invitation expirée')));

  expect(problems, problems.join('\n')).toEqual([]);
});

test('shell pages, from 320 to 2560 px', async ({ page }) => {
  await mockApi(page, LONG_USER);
  const problems: string[] = [];

  await open(page, '/account');
  await expect(page.getByRole('heading', { name: 'Mon compte' })).toBeVisible();
  await page.getByLabel('Mot de passe actuel').fill('x'.repeat(40));
  await page.getByRole('button', { name: 'Changer le mot de passe' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  problems.push(...(await sweep(page, 'mon compte (erreur)')));
  await page.getByRole('button', { name: 'Me déconnecter de partout' }).click();
  problems.push(...(await sweep(page, 'mon compte (confirmation)')));

  for (const path of ['/forbidden', '/page-inconnue']) {
    await open(page, path);
    problems.push(...(await sweep(page, path)));
  }

  // Menu du téléphone ouvert, aux largeurs où il existe (moins de 900 px).
  await page.setViewportSize({ width: 375, height: 812 });
  await open(page, '/account');
  await page.getByRole('button', { name: 'Ouvrir le menu' }).click();
  for (let width = 320; width < 900; width += 40) {
    await page.setViewportSize({ width, height: 812 });
    await settle(page);
    for (const element of await overflowingElements(page)) {
      problems.push(`menu ouvert, ${width} px : ${element}`);
    }
  }
  expect(problems, problems.join('\n')).toEqual([]);
});

test('landscape phones and tablets, menu open', async ({ page }) => {
  await mockApi(page, LONG_USER);
  const problems: string[] = [];
  for (const size of LANDSCAPES) {
    await page.setViewportSize(size);
    for (const path of ['/account', '/forbidden']) {
      await open(page, path);
      for (const element of await overflowingElements(page)) {
        problems.push(`${size.width}×${size.height} ${path} : ${element}`);
      }
    }
    if (size.width < 900) {
      await page.getByRole('button', { name: 'Ouvrir le menu' }).click();
      await settle(page);
      for (const element of await overflowingElements(page)) {
        problems.push(`${size.width}×${size.height} menu : ${element}`);
      }
    }
  }
  expect(problems, problems.join('\n')).toEqual([]);
});

test('200 % zoom (640 px at pixel density 2)', async ({ browser }) => {
  const context = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
    viewport: { width: 640, height: 450 },
    deviceScaleFactor: 2,
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  await mockApi(page, LONG_USER);
  const problems: string[] = [];
  for (const path of ['/account', '/forbidden', '/page-inconnue']) {
    await open(page, path);
    for (const element of await overflowingElements(page)) {
      problems.push(`${path} : ${element}`);
    }
  }
  await page.unrouteAll();
  await mockApi(page, null);
  for (const path of ['/login', '/forgot-password', '/reset-password']) {
    await open(page, path);
    for (const element of await overflowingElements(page)) {
      problems.push(`${path} : ${element}`);
    }
  }
  await context.close();
  expect(problems, problems.join('\n')).toEqual([]);
});
