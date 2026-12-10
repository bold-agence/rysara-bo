/**
 * Écrans Réservations sur l'API de test (base rysara_verif), avec de vraies données :
 * - une demande du site (POST /reservations public) : e-mail « Nouvelle demande » à l'hôtel dont
 *   le lien ouvre la fiche ; confirmation avec le texte relu et modifié (lu dans Mailpit), remise
 *   en « nouvelle », refus avec motif (e-mail lu dans Mailpit) ;
 * - une saisie manuelle en attente : annulation (sans e-mail), remise en attente, suppression ;
 * - liste : onglets, recherche, filtres gardés dans l'adresse, pastille du menu ;
 * - saisie, modification et indisponibilité par la fenêtre du back-office ;
 * - personne avec reservations.view seulement : lecture seule.
 *
 * `GET /admin/accommodations/options` n'existe pas encore dans rysara-api (branche à part) : il est
 * simulé dans le navigateur, avec les vrais identifiants lus dans `GET /admin/accommodations`.
 * Tout le reste passe par l'API de test. Données en @example.com, séjours en 2027.
 */
import { Browser, BrowserContext, Page } from '@playwright/test';
import { ApiSession } from '../support/api-session';
import { SUPERADMIN, loginAs, superadminPassword, uniqueEmail } from '../support/auth';
import { E2E } from '../support/env';
import { PageProblems, expect, test, watchContext } from '../support/fixtures';
import { waitForMail, waitForMatchingMail } from '../support/mailpit';
import { json } from '../support/mock-api';
import { Account, createAccount } from '../support/team';
import { VIEWPORTS } from '../support/viewports';

test.describe.configure({ mode: 'serial' });

/** L'API ne répond qu'une fois l'e-mail remis à Mailpit, parfois lent sur une machine chargée. */
const SENT_EMAIL_TIMEOUT = 30_000;

interface AdminAccommodation {
  readonly id: number;
  readonly slug: string;
  readonly nameFr: string;
  readonly isPublished: boolean;
  readonly stock?: number;
}

interface Created {
  readonly reference: string;
}

const GUEST = {
  firstName: 'Aminata',
  lastName: 'Diop',
  email: uniqueEmail('aminata.diop'),
  phone: '+221 70 000 00 00',
};

let admin: ApiSession;
let accommodations: AdminAccommodation[];
let room: AdminAccommodation;
let website: string;
let manual: string;
let reader: Account;
const pages = {} as Record<'superadmin' | 'reader', Page>;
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
  // Point d'accès à venir dans rysara-api : simulé avec les vraies données.
  await context.route(`${E2E.apiUrl}/admin/accommodations/options`, (route) =>
    route.request().method() === 'OPTIONS'
      ? route.fulfill({
          status: 204,
          headers: {
            'access-control-allow-origin': E2E.boUrl,
            'access-control-allow-credentials': 'true',
            'access-control-allow-methods': 'GET',
            'access-control-allow-headers': 'Authorization, Content-Type',
          },
        })
      : json(
          route,
          200,
          accommodations.map(({ id, slug, nameFr, isPublished }) => ({
            id,
            slug,
            nameFr,
            isPublished,
          })),
        ),
  );
  const page = await context.newPage();
  await loginAs(page, email, password);
  return page;
}

async function openReservation(page: Page, reference: string): Promise<void> {
  await page.goto(`/reservations/${reference}`);
  await expect(page.locator('.detail__meta')).toContainText(reference);
}

function dialog(page: Page, name: string | RegExp) {
  return page.getByRole('dialog', { name });
}

test.beforeAll(async ({ browser }, testInfo) => {
  testInfo.setTimeout(300_000);
  admin = new ApiSession(SUPERADMIN.email, superadminPassword());
  accommodations = await admin.json<AdminAccommodation[]>('GET', '/admin/accommodations');
  room = accommodations.find((item) => item.isPublished && (item.stock ?? 1) >= 1)!;
  expect(room, 'a published accommodation in the seed').toBeDefined();

  // Demande du site, comme le formulaire public (champ piège `website` vide).
  const since = new Date();
  const response = await fetch(`${E2E.apiUrl}/reservations`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      accommodation: room.slug,
      checkIn: '2027-03-10',
      checkOut: '2027-03-12',
      adults: 2,
      ...GUEST,
      language: 'fr',
      message: 'Arrivée tardive, merci.',
    }),
  });
  expect(response.status, `POST /reservations: ${await response.clone().text()}`).toBe(201);
  website = ((await response.json()) as Created).reference;
  // L'e-mail « Nouvelle demande » à l'hôtel : son lien ouvre la fiche dans le back-office.
  const notification = await waitForMatchingMail(
    `subject:"Nouvelle demande ${website}"`,
    (subject) => subject.startsWith(`Nouvelle demande ${website} `),
    since,
  );
  const link = `${E2E.boUrl}/reservations/${website}`;
  expect(notification.Text).toContain(link);

  manual = (
    await admin.json<Created>('POST', '/admin/reservations', {
      accommodationId: room.id,
      checkIn: '2027-04-05',
      checkOut: '2027-04-07',
      roomCount: 1,
      adults: 1,
      children: 0,
      guest: { lastName: 'Ba', firstName: 'Ousmane', email: null, phone: '+221 77 000 00 00' },
      source: 'PHONE',
      status: 'PENDING',
      language: 'fr',
    })
  ).reference;

  reader = await createAccount(
    admin,
    {
      firstName: 'Moussa',
      lastName: 'Ndiaye',
      email: uniqueEmail('moussa.ndiaye'),
      permissions: ['reservations.view'],
    },
    true,
  );
  pages.superadmin = await openBrowser(browser, SUPERADMIN.email, superadminPassword());
  pages.reader = await openBrowser(browser, reader.email, reader.password!);
});

test.afterAll(async () => {
  await Promise.all(contexts.map((context) => context.close()));
  expect(problems.cspViolations, 'CSP violations').toEqual([]);
  expect(problems.pageErrors, 'uncaught page errors').toEqual([]);
});

test('the e-mail link opens the fiche of the request', async () => {
  const page = pages.superadmin;
  await page.goto(`${E2E.boUrl}/reservations/${website}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Aminata Diop' })).toBeVisible();
  await expect(page.locator('.detail__meta .badge')).toHaveText('Nouvelle');
  await expect(page.locator('main')).toContainText('Arrivée tardive, merci.');
  await expect(page.locator('main')).toContainText('demande faite sur le site en français');
  // Montant calculé par l'API, jamais par le back-office.
  await expect(page.locator('main')).toContainText(/\d\sFCFA/);
  await expect(page).toHaveTitle('Fiche réservation · Back-office Rysara');
});

test('list: tabs, search kept in the address, menu badge', async () => {
  const page = pages.superadmin;
  await page.goto('/reservations');
  await expect(page.getByRole('heading', { level: 1, name: 'Réservations' })).toBeVisible();
  await expect(page.locator('a.booking', { hasText: website })).toBeVisible();
  await expect(page.locator('a.booking', { hasText: manual })).toBeVisible();
  const pending = (await admin.json<{ pendingReservations: number }>('GET', '/admin/badges'))
    .pendingReservations;
  await expect(page.locator('.side__nav .count')).toHaveText(String(pending));

  await page.getByRole('tab', { name: /À traiter/ }).click();
  await expect(page).toHaveURL(/\/reservations\?status=PENDING$/);
  await page.getByLabel('Rechercher').fill(manual);
  await expect(page).toHaveURL(new RegExp(`status=PENDING&q=${manual}$`));
  await expect(page.locator('a.booking')).toHaveCount(1);
  await expect(page.locator('a.booking')).toContainText('Ousmane Ba');
  await expect(page.locator('a.booking')).toContainText('En attente');

  // La fiche ouverte depuis la liste y ramène avec les mêmes filtres.
  await page.locator('a.booking').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Ousmane Ba' })).toBeVisible();
  await expect(page.locator('.topbar__position')).toHaveText('1 / 1');
  await page.getByRole('link', { name: '← Toutes les réservations' }).click();
  await expect(page).toHaveURL(new RegExp(`status=PENDING&q=${manual}$`));
  await expect(page.getByLabel('Rechercher')).toHaveValue(manual);
});

test('confirm with the e-mail read and edited before sending', async () => {
  test.setTimeout(120_000);
  const page = pages.superadmin;
  await openReservation(page, website);
  await page.getByRole('button', { name: 'Confirmer le séjour' }).click();
  const window = dialog(page, 'Confirmer le séjour de Aminata Diop');
  await expect(window).toContainText(GUEST.email);
  await expect(window.getByLabel("Envoyer l'e-mail au client")).toBeChecked();
  const subject = await window.getByLabel('Objet').inputValue();
  expect(subject).toContain('Rysara');
  const body = window.getByLabel('Message');
  await body.fill(`${await body.inputValue()}\n\nNous vous attendons avec plaisir (test).`);
  const since = new Date();
  await window.getByRole('button', { name: 'Confirmer et envoyer' }).click();
  await expect(window).toBeHidden({ timeout: SENT_EMAIL_TIMEOUT });
  await expect(page.locator('.toast')).toContainText(
    'Réservation confirmée · e-mail envoyé au client',
  );
  await expect(page.locator('.detail__meta .badge')).toHaveText('Confirmée');
  await expect(page.locator('.decision')).toContainText('Séjour confirmé');
  const mail = await waitForMail(GUEST.email, subject, since);
  expect(mail.Text).toContain('Nous vous attendons avec plaisir (test).');
});

test('back to « nouvelle », then decline with a reason', async () => {
  test.setTimeout(120_000);
  const page = pages.superadmin;
  await openReservation(page, website);
  await page.getByRole('button', { name: 'Remettre en « nouvelle »' }).click();
  const reset = dialog(page, 'Remettre en « nouvelle » ?');
  await expect(reset).toContainText("Aucun e-mail n'est envoyé.");
  await reset.getByRole('button', { name: 'Remettre en « nouvelle »' }).click();
  await expect(page.locator('.detail__meta .badge')).toHaveText('Nouvelle');

  await page.getByRole('button', { name: 'Refuser', exact: true }).click();
  const window = dialog(page, 'Refuser la demande de Aminata Diop');
  const firstSubject = await window.getByLabel('Objet').inputValue();
  await window.getByLabel('Motif').selectOption({ label: 'Nombre de personnes trop élevé' });
  await expect(window.getByLabel('Message')).not.toHaveValue('');
  const subject = await window.getByLabel('Objet').inputValue();
  expect(subject.length).toBeGreaterThan(0);
  expect(firstSubject.length).toBeGreaterThan(0);
  const since = new Date();
  await window.getByRole('button', { name: 'Refuser et envoyer' }).click();
  await expect(window).toBeHidden({ timeout: SENT_EMAIL_TIMEOUT });
  await expect(page.locator('.detail__meta .badge')).toHaveText('Refusée');
  await waitForMail(GUEST.email, subject, since);
});

test('manual entry: cancel without e-mail, back to pending, delete', async () => {
  const page = pages.superadmin;
  await openReservation(page, manual);
  await expect(page.locator('.detail__meta .badge')).toHaveText('En attente');
  await expect(page.getByRole('button', { name: 'Refuser' })).toHaveCount(0);

  await page.locator('.decision').getByRole('button', { name: 'Annuler', exact: true }).click();
  const cancel = dialog(page, 'Annuler le séjour de Ousmane Ba ?');
  await expect(cancel).toContainText("Le client n'est pas prévenu par e-mail.");
  await cancel.getByRole('button', { name: 'Annuler le séjour' }).click();
  await expect(page.locator('.detail__meta .badge')).toHaveText('Annulée');
  await expect(page.locator('.toast')).toContainText('Séjour annulé · dates libérées');

  await page.getByRole('button', { name: 'Remettre en attente' }).click();
  await dialog(page, 'Remettre en attente ?')
    .getByRole('button', { name: 'Remettre en attente' })
    .click();
  await expect(page.locator('.detail__meta .badge')).toHaveText('En attente');

  await page.getByRole('button', { name: 'Supprimer' }).click();
  await dialog(page, `Supprimer la réservation ${manual} ?`)
    .getByRole('button', { name: 'Supprimer définitivement' })
    .click();
  await expect(page).toHaveURL(/\/reservations(\?.*)?$/);
  await expect(page.locator('.toast')).toContainText(`Réservation ${manual} supprimée`);
  expect((await admin.request('GET', `/admin/reservations/${manual}`)).status).toBe(404);
});

test('new reservation, estimate, change and unavailability from the window', async () => {
  test.setTimeout(120_000);
  const page = pages.superadmin;
  await page.goto('/reservations');
  await page.getByRole('button', { name: /Nouvelle réservation/ }).click();
  const window = dialog(page, 'Nouvelle réservation');
  await expect(window.getByRole('tab', { name: 'Indisponibilité' })).toBeVisible();
  await window.getByLabel('Hébergement').selectOption({ label: room.nameFr });
  await window.getByLabel('Arrivée', { exact: true }).fill('2027-05-03');
  await window.getByLabel('Départ', { exact: true }).fill('2027-05-05');
  // Estimation du devis public, 400 ms après la dernière saisie.
  await expect(window.locator('#form-amount-hint')).toHaveText(/^Estimation : [\d\s]+FCFA$/);
  await window.getByLabel('Nom du client').fill('Faye');
  await window.getByLabel('E-mail (facultatif)').fill(uniqueEmail('mame.faye'));
  await window.getByRole('button', { name: 'Enregistrer la réservation' }).click();
  await expect(page).toHaveURL(/\/reservations\/RY-\d+$/);
  const reference = page.url().split('/').pop()!;
  await expect(page.locator('.toast')).toContainText(`Réservation ${reference} enregistrée`);
  await expect(page.locator('.detail__meta .badge')).toHaveText('Confirmée');

  await page.getByRole('button', { name: 'Modifier la réservation' }).click();
  const edit = dialog(page, 'Modifier la réservation');
  await expect(edit.getByLabel('Envoyer la confirmation mise à jour au client')).not.toBeChecked();
  await edit.getByLabel('Adultes').selectOption('2');
  await edit.getByLabel('Montant (FCFA)').fill('99 000');
  await expect(edit.locator('#form-amount-hint')).toHaveText(
    "Saisi à la main : il remplace l'estimation.",
  );
  await edit.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(edit).toBeHidden();
  await expect(page.locator('main')).toContainText('99 000 FCFA');
  await expect(page.locator('main')).toContainText('Saisi à la main');
  await expect(page.locator('main')).toContainText('2 adultes');

  await page.goto('/reservations');
  await page.getByRole('button', { name: /Nouvelle réservation/ }).click();
  const block = dialog(page, 'Nouvelle réservation');
  await block.getByRole('tab', { name: 'Indisponibilité' }).click();
  await expect(dialog(page, 'Rendre indisponible')).toBeVisible();
  const unavailable = dialog(page, 'Rendre indisponible');
  await unavailable.getByLabel('Hébergement').selectOption({ label: room.nameFr });
  await unavailable.getByLabel('Du (1re nuit)').fill('2027-06-01');
  await unavailable.getByLabel('Au (réouverture)').fill('2027-06-03');
  await unavailable.getByLabel('Motif').selectOption({ label: 'Entretien' });
  await unavailable.getByRole('button', { name: 'Rendre indisponible' }).click();
  await expect(page.locator('.toast')).toContainText(
    `${room.nameFr} indisponible du 1 juin 2027 au 3 juin 2027`,
  );
});

test('reservations.view only: read-only fiche, no new reservation', async () => {
  const page = pages.reader;
  await page.goto('/');
  await expect(page).toHaveURL(/\/reservations$/);
  await expect(page.getByRole('button', { name: /Nouvelle réservation/ })).toHaveCount(0);
  await openReservation(page, website);
  await expect(page.locator('.decision')).toContainText('Lecture seule');
  await expect(page.locator('.decision button')).toHaveCount(0);
  await expect(page.locator('#note')).toHaveCount(0);
  await page.goto('/users');
  await expect(page.getByRole('heading', { name: 'Accès refusé' })).toBeVisible();
});
