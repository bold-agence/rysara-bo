/**
 * Connexion : contrôles du formulaire, identifiants refusés, retour à la page demandée, cookie de
 * session ou persistant (« Rester connecté »), déconnexion, pages 404 et 403, non-indexation.
 * API de test sur rysara_verif (superadmin du seed).
 */
import {
  REFRESH_COOKIE,
  SUPERADMIN,
  loginAs,
  refreshCookie,
  submitLogin,
  superadminPassword,
} from '../support/auth';
import { expect, test } from '../support/fixtures';

const DAY_S = 24 * 60 * 60;

test('the back-office is never indexed', async ({ page, request }) => {
  const response = await page.goto('/login');
  expect(response?.headers()['x-robots-tag']).toBe('noindex, nofollow');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');
  const robots = await request.get('/robots.txt');
  expect(await robots.text()).toContain('Disallow: /');
});

test('the form checks its fields before calling the API', async ({ page }) => {
  let loginCalls = 0;
  page.on('request', (request) => {
    if (request.url().endsWith('/auth/login')) {
      loginCalls++;
    }
  });
  await page.goto('/login');
  await expect(page).toHaveTitle('Connexion · Back-office Rysara');
  await expect(page.getByLabel('Rester connecté')).not.toBeChecked();

  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page.getByRole('alert')).toHaveText('Adresse e-mail invalide.');
  await expect(page.getByLabel('E-mail')).toHaveAttribute('aria-invalid', 'true');

  await page.getByLabel('E-mail').fill(SUPERADMIN.email);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page.getByRole('alert')).toHaveText('Indiquez votre mot de passe.');
  expect(loginCalls).toBe(0);

  // Œil du mot de passe : afficher puis masquer.
  const password = page.getByLabel('Mot de passe', { exact: true });
  await password.fill('quelque-chose');
  await page.getByRole('button', { name: 'Afficher le mot de passe' }).click();
  await expect(password).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Masquer le mot de passe' }).click();
  await expect(password).toHaveAttribute('type', 'password');
});

test('wrong credentials are refused with the translated message', async ({ page, context }) => {
  await page.goto('/login');
  await submitLogin(page, SUPERADMIN.email, 'mauvais-mot-de-passe');
  await expect(page.getByRole('alert')).toHaveText('E-mail ou mot de passe incorrect.');
  await expect(page).toHaveURL(/\/login$/);
  expect(await refreshCookie(context)).toBeUndefined();
});

test('a protected page leads to the login, then back to it (session cookie)', async ({
  page,
  context,
}) => {
  await page.goto('/account');
  await expect(page).toHaveURL(/\/login\?returnUrl=%2Faccount$/);

  await submitLogin(page, SUPERADMIN.email, superadminPassword());
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByRole('heading', { name: 'Mon compte' })).toBeVisible();
  await expect(page).toHaveTitle('Mon compte · Back-office Rysara');
  await expect(page.locator('.facts')).toContainText(SUPERADMIN.email);
  await expect(page.locator('.facts')).toContainText('Superadmin');

  // Sans « Rester connecté » : cookie de session (effacé à la fermeture du navigateur).
  const cookie = await refreshCookie(context);
  expect(cookie).toMatchObject({
    name: REFRESH_COOKIE,
    httpOnly: true,
    sameSite: 'Strict',
    path: '/api/auth',
    expires: -1,
  });

  // Rechargement : la session reprend grâce au cookie (jeton d'accès en mémoire seulement).
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Mon compte' })).toBeVisible();
  expect(
    await page.evaluate(() => [localStorage.length, sessionStorage.length]),
    'nothing stored by the back-office',
  ).toEqual([0, 0]);

  // Déjà connecté : la connexion renvoie vers l'accueil (première page du menu, ici les réservations).
  await page.goto('/login');
  await expect(page).toHaveURL(/\/reservations$/);

  // Déconnexion depuis la barre latérale.
  await page.getByRole('button', { name: 'Déconnexion' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.locator('.toast')).toHaveText('Déconnexion effectuée.');
  expect(await refreshCookie(context)).toBeUndefined();
  await page.goto('/account');
  await expect(page).toHaveURL(/\/login\?returnUrl=%2Faccount$/);
});

test('« Rester connecté » keeps a 7-day cookie; 404 and 403 pages', async ({ page, context }) => {
  await loginAs(page, SUPERADMIN.email, superadminPassword(), { rememberMe: true });
  const cookie = await refreshCookie(context);
  const remaining = (cookie?.expires ?? 0) - Date.now() / 1000;
  expect(remaining).toBeGreaterThan(7 * DAY_S - 120);
  expect(remaining).toBeLessThanOrEqual(7 * DAY_S + 5);

  // Barre latérale : nom, e-mail, lien vers le site public.
  await expect(page.locator('.side__name')).toHaveText(
    `${SUPERADMIN.firstName} ${SUPERADMIN.lastName}`,
  );
  await expect(page.locator('.side__email')).toHaveText(SUPERADMIN.email);
  await expect(
    page.locator('.side__links').getByRole('link', { name: 'Voir le site' }),
  ).toHaveAttribute('target', '_blank');

  await page.goto('/page-inconnue');
  await expect(page.getByRole('heading', { name: 'Page introuvable' })).toBeVisible();
  await expect(page).toHaveTitle('Page introuvable · Back-office Rysara');
  await page.getByRole('link', { name: "Retour à l'accueil" }).click();
  await expect(page).toHaveURL(/\/reservations$/);

  await page.goto('/forbidden');
  await expect(page.getByRole('heading', { name: 'Accès refusé' })).toBeVisible();

  await page.getByRole('button', { name: 'Déconnexion' }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect(await refreshCookie(context)).toBeUndefined();
});

test('an unknown address without session leads to the login', async ({ page }) => {
  await page.goto('/reservations/RY-0001');
  await expect(page).toHaveURL(/\/login\?returnUrl=%2Freservations%2FRY-0001$/);
  await expect(page.getByRole('heading', { name: 'Connexion' })).toBeVisible();
});
