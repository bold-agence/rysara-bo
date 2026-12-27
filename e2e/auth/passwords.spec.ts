/**
 * Mots de passe et invitation, avec les vrais e-mails de l'API de test lus dans Mailpit :
 * invitation acceptée, mot de passe oublié puis réinitialisé, changement depuis « Mon compte »
 * (les autres appareils sont déconnectés), liens invalides ou déjà servis.
 * Les tests s'enchaînent sur la même personne invitée (adresse unique en @example.com).
 */
import {
  invite,
  loginAs,
  randomPassword,
  submitLogin,
  superadminAccessToken,
  uniqueEmail,
} from '../support/auth';
import { E2E } from '../support/env';
import { expect, test } from '../support/fixtures';
import { MAIL_SUBJECTS, backOfficeLink, waitForMail } from '../support/mailpit';
import { throttleSlot } from '../support/throttle';
import { VIEWPORTS } from '../support/viewports';

test.describe.configure({ mode: 'serial' });

const invitee = {
  firstName: 'Awa',
  lastName: 'Ndiaye',
  email: uniqueEmail('invitee'),
  permissions: ['messages.read', 'reservations.view'],
};
let password = randomPassword();
let invitationLink = '';
let resetLink = '';

test('an invited person activates the account from the e-mail link', async ({ page }) => {
  const since = new Date();
  await invite(await superadminAccessToken(), invitee);
  const mail = await waitForMail(invitee.email, MAIL_SUBJECTS.invitation, since);
  // Le lien de l'e-mail mène au back-office des tests : ADMIN_URL de l'API = E2E_BO_URL.
  invitationLink = backOfficeLink(mail, '/accept-invitation');
  expect(invitationLink.startsWith(`${E2E.boUrl}/accept-invitation?token=`)).toBe(true);

  await page.goto(invitationLink);
  await expect(
    page.getByRole('heading', { name: `Bienvenue, ${invitee.firstName}` }),
  ).toBeVisible();
  // Le jeton quitte la barre d'adresse (historique, partage d'écran).
  await expect(page).toHaveURL(/\/accept-invitation$/);
  await expect(page.getByLabel('E-mail')).toHaveValue(invitee.email);
  await expect(page.getByLabel('E-mail')).toHaveAttribute('readonly', '');

  const submit = page.getByRole('button', { name: 'Activer mon compte' });
  await page.getByLabel('Mot de passe', { exact: true }).fill('court');
  await page.getByLabel('Confirmation').fill('court');
  await submit.click();
  await expect(page.getByRole('alert')).toHaveText(
    'Le mot de passe doit faire 10 caractères au moins.',
  );
  await page.getByLabel('Mot de passe', { exact: true }).fill(password);
  await page.getByLabel('Confirmation').fill(`${password}-autre`);
  await submit.click();
  await expect(page.getByRole('alert')).toHaveText(
    'Les deux mots de passe ne sont pas identiques.',
  );

  await page.getByLabel('Confirmation').fill(password);
  await throttleSlot('accept-invitation');
  await submit.click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.locator('.toast')).toHaveText('Compte activé. Connectez-vous pour commencer.');
  await expect(page.getByLabel('E-mail')).toHaveValue(invitee.email);

  await page.getByLabel('Mot de passe', { exact: true }).fill(password);
  await throttleSlot('login');
  await page.getByRole('button', { name: 'Se connecter' }).click();
  // Accueil : première page du menu permise (ici les réservations).
  await expect(page).toHaveURL(/\/reservations$/);
  await page.getByRole('link', { name: 'Mon compte' }).first().click();
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.locator('.facts')).toContainText('Utilisateur · 2 permissions');
  await expect(page.locator('.access li')).toHaveText([
    'Voir les réservations',
    'Lire les messages',
  ]);
  await expect(page.locator('.side__name')).toHaveText(`${invitee.firstName} ${invitee.lastName}`);

  // Le lien a servi : il ne vaut plus rien.
  await page.goto(invitationLink);
  await expect(page.getByRole('heading', { name: 'Invitation expirée' })).toBeVisible();
});

test('a forgotten password is reset from the e-mail link', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(invitee.email);
  await page.getByRole('link', { name: 'Mot de passe oublié ?' }).click();
  await expect(page).toHaveURL(/\/forgot-password$/);
  await expect(page.getByLabel('E-mail')).toHaveValue(invitee.email);

  const since = new Date();
  await throttleSlot('forgot-password');
  await page.getByRole('button', { name: 'Envoyer le lien' }).click();
  await expect(page.locator('.sent')).toContainText(`Si un compte correspond à ${invitee.email}`);

  const mail = await waitForMail(invitee.email, MAIL_SUBJECTS.reset, since);
  resetLink = backOfficeLink(mail, '/reset-password');
  await page.goto(resetLink);
  await expect(page.getByRole('heading', { name: 'Nouveau mot de passe' })).toBeVisible();
  await expect(page).toHaveURL(/\/reset-password$/);

  password = randomPassword();
  await page.getByLabel('Nouveau mot de passe').fill(password);
  await page.getByLabel('Confirmation').fill(password);
  await throttleSlot('reset-password');
  await page.getByRole('button', { name: 'Enregistrer le mot de passe' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.locator('.toast')).toHaveText(
    'Mot de passe enregistré. Connectez-vous avec le nouveau.',
  );

  await submitLogin(page, invitee.email, password);
  // Accueil : première page du menu permise (ici les réservations).
  await expect(page).toHaveURL(/\/reservations$/);

  await page.goto(resetLink);
  await expect(page.getByRole('heading', { name: 'Nouveau mot de passe' })).toBeVisible();
  await page.getByLabel('Nouveau mot de passe').fill(randomPassword());
  await page
    .getByLabel('Confirmation')
    .fill(await page.getByLabel('Nouveau mot de passe').inputValue());
  await throttleSlot('reset-password');
  await page.getByRole('button', { name: 'Enregistrer le mot de passe' }).click();
  await expect(page.getByRole('heading', { name: 'Lien expiré' })).toBeVisible();
});

test('the password changes from « Mon compte » and closes the other devices', async ({
  page,
  browser,
  watch,
}) => {
  // Deux connexions de suite : l'attente du créneau (5 par minute) peut prendre jusqu'à 62 s.
  test.setTimeout(180_000);
  const device = await browser.newContext({
    baseURL: E2E.boUrl,
    viewport: VIEWPORTS.desktop,
    locale: 'fr-FR',
  });
  await watch(device);
  const devicePage = await device.newPage();
  await loginAs(devicePage, invitee.email, password);
  await devicePage.goto('/forbidden');

  await loginAs(page, invitee.email, password);
  await page.goto('/account');
  const next = randomPassword();
  await page.getByLabel('Mot de passe actuel').fill('pas-le-bon-mot-de-passe');
  await page.getByLabel('Nouveau mot de passe').fill(next);
  await page.getByLabel('Confirmation').fill(next);
  await throttleSlot('password');
  await page.getByRole('button', { name: 'Changer le mot de passe' }).click();
  await expect(page.getByRole('alert')).toHaveText('Le mot de passe actuel est incorrect.');

  await page.getByLabel('Mot de passe actuel').fill(password);
  await throttleSlot('password');
  await page.getByRole('button', { name: 'Changer le mot de passe' }).click();
  await expect(page.locator('.toast')).toHaveText(
    'Mot de passe modifié. Vos autres appareils sont déconnectés.',
  );
  await expect(page.getByLabel('Mot de passe actuel')).toHaveValue('');
  password = next;

  // Cet appareil reste connecté, même après un rechargement.
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Mon compte' })).toBeVisible();

  // L'autre appareil : son prochain appel à l'API est refusé.
  await devicePage.getByRole('link', { name: 'Mon compte' }).click();
  await expect(devicePage).toHaveURL(/\/login(\?returnUrl=%2Faccount)?$/);
  await expect(devicePage.locator('.notice')).toBeVisible();
  await device.close();
});

test('invalid links show their own page without exposing the token', async ({ page }) => {
  let invitationChecks = 0;
  page.on('request', (request) => {
    if (request.url().includes('/auth/invitation')) {
      invitationChecks++;
    }
  });
  await page.goto('/reset-password');
  await expect(page.getByRole('heading', { name: 'Lien expiré' })).toBeVisible();
  await page.goto('/reset-password?token=%3Cscript%3E');
  await expect(page.getByRole('heading', { name: 'Lien expiré' })).toBeVisible();
  await expect(page).toHaveURL(/\/reset-password$/);

  await page.goto('/accept-invitation?token=%3Cscript%3E');
  await expect(page.getByRole('heading', { name: 'Invitation expirée' })).toBeVisible();
  expect(invitationChecks, 'malformed token never sent').toBe(0);

  await page.goto('/accept-invitation?token=jeton-inconnu');
  await expect(page.getByRole('heading', { name: 'Invitation expirée' })).toBeVisible();
  await expect(page).toHaveURL(/\/accept-invitation$/);
  expect(invitationChecks).toBe(1);
});
