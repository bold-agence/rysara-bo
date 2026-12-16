/**
 * Écran Utilisateurs sur l'API de test (base rysara_verif), avec de vrais comptes :
 * - superadmin (créé au lancement de l'API de test) ;
 * - gestionnaire limité : users.manage, reservations.view, messages.read ;
 * - personne sans users.manage : reservations.view ;
 * - personne gérée : reservations.view et accommodations.pricing (permission que le gestionnaire
 *   n'a pas) ;
 * - autre gestionnaire de l'équipe, invitation laissée en attente.
 *
 * Matrice des permissions : menus et écrans refusés, cases grisées (miroir de assertCanGrant),
 * fiches en lecture seule (soi-même, superadmin, autre gestionnaire), refus de l'API traduits.
 * Parcours : invitation (e-mail lu dans Mailpit), renvoi, suppression, désactivation (sessions
 * coupées), réactivation, transfert du rôle de superadmin (rendu ensuite au superadmin de départ).
 *
 * Chaque compte garde un seul navigateur pour toute la série : l'API limite les connexions
 * (5 par minute) et refuse un cookie de rafraîchissement réutilisé. Données en @example.com.
 */
import { Browser, BrowserContext, Page } from '@playwright/test';
import { ApiSession } from '../support/api-session';
import { SUPERADMIN, loginAs, superadminPassword, uniqueEmail } from '../support/auth';
import { E2E } from '../support/env';
import { PageProblems, expect, test, watchContext } from '../support/fixtures';
import {
  Account,
  Person,
  Summary,
  createAccount,
  invitationStatus,
  invitationToken,
} from '../support/team';
import { throttleSlot } from '../support/throttle';
import { VIEWPORTS } from '../support/viewports';

test.describe.configure({ mode: 'serial' });

/** L'API ne répond qu'une fois l'e-mail remis à Mailpit, parfois lent sur une machine chargée. */
const SENT_EMAIL_TIMEOUT = 30_000;

const PEOPLE = {
  manager: {
    firstName: 'Awa',
    lastName: 'Diallo',
    email: uniqueEmail('awa.diallo'),
    permissions: ['users.manage', 'reservations.view', 'messages.read'],
  },
  basic: {
    firstName: 'Moussa',
    lastName: 'Ndiaye',
    email: uniqueEmail('moussa.ndiaye'),
    permissions: ['reservations.view'],
  },
  target: {
    firstName: 'Fatou',
    lastName: 'Ba',
    email: uniqueEmail('fatou.ba'),
    permissions: ['reservations.view', 'accommodations.pricing'],
  },
  otherManager: {
    firstName: 'Ibrahima',
    lastName: 'Sow',
    email: uniqueEmail('ibrahima.sow'),
    permissions: ['users.manage'],
  },
} satisfies Record<string, Person>;

let admin: ApiSession;
let superadminId: number;
const accounts = {} as Record<keyof typeof PEOPLE, Account>;
const pages = {} as Record<'superadmin' | 'manager' | 'basic' | 'target', Page>;
const contexts: BrowserContext[] = [];
const problems: PageProblems = { cspViolations: [], pageErrors: [] };

async function openBrowser(browser: Browser, email: string, password: string): Promise<Page> {
  const context = await browser.newContext({
    baseURL: E2E.boUrl,
    viewport: VIEWPORTS.desktop,
    locale: 'fr-FR',
    timezoneId: 'Africa/Dakar',
  });
  contexts.push(context);
  await watchContext(context, problems);
  const page = await context.newPage();
  await loginAs(page, email, password);
  return page;
}

async function summaryOf(id: number): Promise<Summary> {
  return admin.json<Summary>('GET', `/admin/users/${id}`);
}

/** Ligne de la liste, repérée par l'e-mail (unique). */
function row(page: Page, email: string) {
  return page.locator('a.user', { hasText: email });
}

/** Lignes par page de la liste (LIST_PAGE_SIZE du back-office). */
const TEAM_PAGE_SIZE = 10;

/**
 * Ouvre la page de la liste où se trouve la personne (ordre de GET /admin/users : la base de
 * vérification garde les comptes des passages précédents, la personne peut être en page 2 ou plus).
 */
async function goToRow(page: Page, email: string) {
  const team = await admin.json<Summary[]>('GET', '/admin/users');
  const index = team.findIndex((person) => person.email === email);
  expect(index, `${email} in GET /admin/users`).toBeGreaterThanOrEqual(0);
  const number = Math.floor(index / TEAM_PAGE_SIZE) + 1;
  await page.goto(number > 1 ? `/users?page=${number}` : '/users');
  await expect(row(page, email)).toBeVisible();
  return row(page, email);
}

function box(page: Page, prefix: 'invite' | 'user', code: string) {
  return page.locator(`#${prefix}-permission-${code.replace('.', '-')}`);
}

async function openUser(page: Page, id: number, heading: string): Promise<void> {
  await page.goto(`/users/${id}`);
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
}

test.beforeAll(async ({ browser }, testInfo) => {
  testInfo.setTimeout(300_000);
  admin = new ApiSession(SUPERADMIN.email, superadminPassword());
  accounts.manager = await createAccount(admin, PEOPLE.manager, true);
  accounts.basic = await createAccount(admin, PEOPLE.basic, true);
  accounts.target = await createAccount(admin, PEOPLE.target, true);
  accounts.otherManager = await createAccount(admin, PEOPLE.otherManager, false);
  const team = await admin.json<Summary[]>('GET', '/admin/users');
  superadminId = team.find((person) => person.email === SUPERADMIN.email)!.id;

  pages.superadmin = await openBrowser(browser, SUPERADMIN.email, superadminPassword());
  for (const name of ['manager', 'basic', 'target'] as const) {
    pages[name] = await openBrowser(browser, accounts[name].email, accounts[name].password!);
  }
});

test.afterAll(async () => {
  await Promise.all(contexts.map((context) => context.close()));
  expect(problems.cspViolations, 'CSP violations').toEqual([]);
  expect(problems.pageErrors, 'uncaught page errors').toEqual([]);
});

test('without users.manage: no menu entry, screens refused', async () => {
  const page = pages.basic;
  await page.goto('/account');
  await expect(page.getByRole('heading', { name: 'Mon compte' })).toBeVisible();
  await expect(page.locator('.side__nav').getByRole('link', { name: 'Utilisateurs' })).toHaveCount(
    0,
  );
  for (const path of ['/users', `/users/${accounts.target.id}`]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: 'Accès refusé' })).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
  }
});

test('superadmin: every box can be granted, actions on every other person', async () => {
  const page = pages.superadmin;
  await page.goto('/users');
  await expect(page.getByRole('heading', { level: 1, name: 'Utilisateurs' })).toBeVisible();
  // 10 personnes par page ; le superadmin est toujours en tête de la page 1.
  const teamSize = (await admin.json<Summary[]>('GET', '/admin/users')).length;
  await expect(page.locator('a.user')).toHaveCount(Math.min(TEAM_PAGE_SIZE, teamSize));
  for (const account of Object.values(accounts)) {
    await goToRow(page, account.email);
  }
  await expect(await goToRow(page, accounts.otherManager.email)).toContainText(
    'Invitation envoyée',
  );
  await page.goto('/users');
  await expect(row(page, SUPERADMIN.email)).toHaveAttribute('href', '/account');
  await expect(row(page, SUPERADMIN.email)).toContainText('· Vous');
  // Onglet « Inviter une personne », gardé dans l'adresse.
  await page.getByRole('tab', { name: 'Inviter une personne' }).click();
  await expect(page).toHaveURL(/\/users\?vue=inviter$/);
  const boxes = page.locator('.invite input[type="checkbox"]');
  await expect(boxes).toHaveCount(13);
  await expect(page.locator('.invite input[type="checkbox"]:disabled')).toHaveCount(0);
  await page.getByRole('tab', { name: /^Équipe/ }).click();
  await expect(page).toHaveURL(/\/users$/);

  await (await goToRow(page, accounts.otherManager.email)).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Ibrahima Sow' })).toBeVisible();
  await expect(page.getByRole('button', { name: "Renvoyer l'invitation" })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Supprimer le compte' })).toBeVisible();
  // Transfert : vers un compte actif seulement.
  await expect(page.getByRole('button', { name: 'Transférer le rôle de superadmin' })).toHaveCount(
    0,
  );
});

test('limited manager: greyed boxes, read-only pages, kept permissions', async () => {
  const page = pages.manager;
  await page.goto('/users?vue=inviter');
  await expect(page.getByRole('heading', { level: 1, name: 'Utilisateurs' })).toBeVisible();
  const enabled = page.locator('.invite input[type="checkbox"]:enabled');
  await expect(enabled).toHaveCount(2);
  await expect(box(page, 'invite', 'reservations.view')).toBeEnabled();
  await expect(box(page, 'invite', 'messages.read')).toBeEnabled();
  await expect(box(page, 'invite', 'users.manage')).toBeDisabled();
  await expect(page.locator('.invite')).toContainText('Réservée au superadmin');

  // Lecture seule : superadmin, autre gestionnaire de l'équipe, soi-même.
  await openUser(page, superadminId, `${SUPERADMIN.firstName} ${SUPERADMIN.lastName}`);
  await expect(page.locator('.aside-panel')).toContainText('Personne ne peut modifier');
  await openUser(page, accounts.otherManager.id, 'Ibrahima Sow');
  await expect(page.locator('.aside-panel')).toContainText('seul le superadmin peut');
  await openUser(page, accounts.manager.id, 'Awa Diallo');
  await expect(page.locator('.aside-panel')).toContainText("C'est votre compte");
  for (const name of [
    'Supprimer le compte',
    'Désactiver le compte',
    'Enregistrer les permissions',
  ]) {
    await expect(page.getByRole('button', { name })).toHaveCount(0);
  }

  // Personne gérée : la permission que le gestionnaire n'a pas reste cochée et grisée.
  await openUser(page, accounts.target.id, 'Fatou Ba');
  await expect(box(page, 'user', 'accommodations.pricing')).toBeChecked();
  await expect(box(page, 'user', 'accommodations.pricing')).toBeDisabled();
  await box(page, 'user', 'reservations.view').uncheck();
  await box(page, 'user', 'messages.read').check();
  await page.getByRole('button', { name: 'Enregistrer les permissions' }).click();
  await expect(page.locator('.toast')).toContainText('Permissions enregistrées');
  expect((await summaryOf(accounts.target.id)).permissions.sort()).toEqual([
    'accommodations.pricing',
    'messages.read',
  ]);
});

test('a refusal of the API is translated, and the boxes follow the new rights', async () => {
  const page = pages.manager;
  await openUser(page, accounts.target.id, 'Fatou Ba');
  await expect(box(page, 'user', 'messages.read')).toBeEnabled();
  // Le superadmin retire « Lire les messages » au gestionnaire pendant qu'il a la fiche ouverte.
  await admin.json('PUT', `/admin/users/${accounts.manager.id}/permissions`, {
    permissions: ['users.manage', 'reservations.view'],
  });
  await box(page, 'user', 'messages.read').uncheck();
  await page.getByRole('button', { name: 'Enregistrer les permissions' }).click();
  await expect(page.locator('.permissions [role="alert"]')).toHaveText(
    'Vous ne pouvez pas retirer une permission que vous n’avez pas.',
  );
  await expect(box(page, 'user', 'messages.read')).toBeDisabled();
  await expect(box(page, 'user', 'messages.read')).toBeChecked();
  expect((await summaryOf(accounts.target.id)).permissions).toContain('messages.read');
  await admin.json('PUT', `/admin/users/${accounts.manager.id}/permissions`, {
    permissions: PEOPLE.manager.permissions,
  });
});

test('invitation from the panel, resend, then deletion (Mailpit)', async () => {
  const page = pages.manager;
  await page.goto('/users?vue=inviter');
  const panel = page.locator('.invite');
  await panel.getByRole('button', { name: "Envoyer l'invitation" }).click();
  await expect(panel.getByRole('alert')).toHaveText('Certains champs sont à corriger.');
  await expect(panel.locator('#invite-firstName-error')).toHaveText('Indiquez le prénom.');
  await expect(page.locator('#invite-firstName')).toBeFocused();

  await page.getByLabel('Prénom').fill('Mame');
  await page.getByLabel('Nom', { exact: true }).fill('Faye');
  await page.getByLabel('E-mail').fill(accounts.target.email);
  await throttleSlot('invitations');
  await panel.getByRole('button', { name: "Envoyer l'invitation" }).click();
  await expect(panel.locator('#invite-email-error')).toHaveText(
    'Une personne utilise déjà cette adresse e-mail.',
  );

  const email = uniqueEmail('mame.faye');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Téléphone (facultatif)').fill('00 00 00 00 00');
  await box(page, 'invite', 'reservations.view').check();
  const sentAt = new Date();
  await throttleSlot('invitations');
  await panel.getByRole('button', { name: "Envoyer l'invitation" }).click();
  await expect(page.locator('.toast')).toContainText(`Invitation envoyée à ${email}`, {
    timeout: SENT_EMAIL_TIMEOUT,
  });
  // Retour sur l'équipe, où la personne invitée apparaît.
  await expect(page).toHaveURL(/\/users$/);
  const invited = await goToRow(page, email);
  await expect(invited).toContainText('Invitation envoyée');
  await expect(invited).toContainText(/Expire le/);
  const firstToken = await invitationToken(email, sentAt);
  expect(await invitationStatus(firstToken)).toBe(200);

  await invited.click();
  await expect(page.getByRole('heading', { level: 1, name: 'Mame Faye' })).toBeVisible();
  await expect(page.locator('.facts')).toContainText('00 00 00 00 00');
  const resentAt = new Date();
  await throttleSlot('invitations');
  await page.getByRole('button', { name: "Renvoyer l'invitation" }).click();
  await expect(page.locator('.toast')).toContainText(`Invitation renvoyée à ${email}`, {
    timeout: SENT_EMAIL_TIMEOUT,
  });
  const secondToken = await invitationToken(email, resentAt);
  expect(secondToken).not.toBe(firstToken);
  expect(await invitationStatus(firstToken)).not.toBe(200);
  expect(await invitationStatus(secondToken)).toBe(200);

  await page.getByRole('button', { name: 'Supprimer le compte' }).click();
  const dialog = page.getByRole('dialog', { name: 'Supprimer Mame Faye ?' });
  await expect(dialog).toContainText("L'invitation est annulée");
  await dialog.getByRole('button', { name: 'Supprimer définitivement' }).click();
  await expect(page).toHaveURL(/\/users$/);
  await expect(page.locator('.toast')).toContainText('Compte de Mame Faye supprimé');
  await expect(row(page, email)).toHaveCount(0);
  const team = await admin.json<Summary[]>('GET', '/admin/users');
  expect(team.some((person) => person.email === email)).toBe(false);
  expect(await invitationStatus(secondToken)).not.toBe(200);
});

test('disabling cuts the sessions at once; enabling gives the access back', async () => {
  const page = pages.superadmin;
  await pages.target.goto('/account');
  await expect(pages.target.getByRole('heading', { name: 'Mon compte' })).toBeVisible();

  await openUser(page, accounts.target.id, 'Fatou Ba');
  const disable = page.getByRole('button', { name: 'Désactiver le compte' });
  await disable.click();
  const dialog = page.getByRole('dialog', { name: 'Désactiver Fatou Ba ?' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Annuler' })).toBeFocused();
  // Page inerte derrière la fenêtre, Échap ferme, le focus revient au bouton.
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(disable).toBeFocused();

  await disable.click();
  await dialog.getByRole('button', { name: 'Désactiver', exact: true }).click();
  await expect(page.locator('.toast')).toContainText('Compte désactivé');
  await expect(page.locator('.facts')).toContainText('Désactivé');
  expect((await summaryOf(accounts.target.id)).status).toBe('DISABLED');

  // La session de la personne ne reprend plus.
  await pages.target.reload();
  await expect(pages.target.getByRole('heading', { name: 'Connexion' })).toBeVisible();

  await page.getByRole('button', { name: 'Réactiver le compte' }).click();
  await page
    .getByRole('dialog', { name: 'Réactiver Fatou Ba ?' })
    .getByRole('button', { name: 'Réactiver', exact: true })
    .click();
  await expect(page.locator('.toast')).toContainText('Compte réactivé');
  await expect(page.getByRole('button', { name: 'Désactiver le compte' })).toBeVisible();
  expect((await summaryOf(accounts.target.id)).status).toBe('ACTIVE');
});

test('transfer of the superadmin role, confirmed with the password', async () => {
  const page = pages.superadmin;
  await openUser(page, accounts.target.id, 'Fatou Ba');
  await page.getByRole('button', { name: 'Transférer le rôle de superadmin' }).click();
  const dialog = page.getByRole('dialog', { name: 'Transférer le rôle de superadmin' });
  const password = dialog.getByLabel('Votre mot de passe');
  await expect(password).toBeFocused();

  await password.fill('mauvais-mot-de-passe');
  await throttleSlot('transfer-superadmin');
  await dialog.getByRole('button', { name: 'Transférer le rôle' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Le mot de passe actuel est incorrect.');
  await expect(password).toHaveValue('');

  await password.fill(superadminPassword());
  await throttleSlot('transfer-superadmin');
  await dialog.getByRole('button', { name: 'Transférer le rôle' }).click();
  await expect(page.locator('.toast')).toContainText('Fatou Ba est maintenant superadmin');
  await expect(dialog).toBeHidden();
  await expect(page.locator('.facts')).toContainText('Superadmin');
  await expect(page.locator('.aside-panel')).toContainText('Personne ne peut modifier');
  expect((await summaryOf(accounts.target.id)).isSuperadmin).toBe(true);

  // L'ancien superadmin garde toutes les permissions, dont « Gérer l'équipe ».
  await expect(await goToRow(page, SUPERADMIN.email)).toContainText("Gère l'équipe");
  await expect(await goToRow(page, accounts.target.email)).toContainText('Superadmin');

  // Le rôle est rendu au superadmin de départ, pour les autres tests.
  const target = new ApiSession(accounts.target.email, accounts.target.password!);
  await throttleSlot('transfer-superadmin');
  await target.json('POST', `/admin/users/${superadminId}/transfer-superadmin`, {
    currentPassword: accounts.target.password,
  });
  expect((await summaryOf(superadminId)).isSuperadmin).toBe(true);
});
