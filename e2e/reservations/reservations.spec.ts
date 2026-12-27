/**
 * Écrans Réservations sur l'API de test (base rysara_verif), avec de vraies données :
 * - une demande du site (POST /reservations public) : e-mail « Nouvelle demande » à l'hôtel dont
 *   le lien ouvre la fiche ; confirmation avec le texte relu et modifié (lu dans Mailpit), remise
 *   en « nouvelle », refus avec motif (e-mail lu dans Mailpit) ;
 * - une saisie manuelle en attente : annulation (client sans e-mail), remise en attente, suppression ;
 * - annulation d'un séjour confirmé : e-mail coché d'office pour une demande du site, relu et
 *   modifié (lu dans Mailpit) ; décoché pour une saisie manuelle ;
 * - liste : onglets (dont « Expirées », comparé à counts.EXPIRED), recherche, filtres gardés dans
 *   l'adresse, pastille du menu ;
 * - services d'une demande du site en attente : jours préremplis, aucun choix d'e-mail envoyé
 *   (l'API le refuse hors réservation confirmée) ;
 * - saisie manuelle complète (tous les champs, vérifiés dans l'API), estimation, modification et
 *   indisponibilité par la fenêtre du back-office ;
 * - personne avec reservations.view seulement : lecture seule.
 *
 * Tout passe par l'API de test. Données en @example.com, séjours en 2027, jamais en mai (mois
 * des tests des disponibilités, sur la même base).
 */
import { Browser, BrowserContext, Locator, Page } from '@playwright/test';
import { ApiSession } from '../support/api-session';
import { SUPERADMIN, loginAs, superadminPassword, uniqueEmail } from '../support/auth';
import { E2E } from '../support/env';
import { PageProblems, expect, test, watchContext } from '../support/fixtures';
import { waitForMail, waitForMatchingMail } from '../support/mailpit';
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
  readonly category?: 'ROOM' | 'STUDIO';
  readonly stock?: number;
  readonly maxAdults?: number;
  readonly maxChildren?: number;
  readonly minimumNights?: number;
  readonly nightlyRate?: number | null;
}

/** Libellé du nombre dans la saisie : « Chambres » ou « Studios » selon la catégorie. */
function roomsLabel(accommodation: AdminAccommodation): string {
  return accommodation.category === 'STUDIO' ? 'Studios' : 'Chambres';
}

interface PublicExtra {
  readonly code: string;
  readonly name: { readonly fr: string };
  readonly billing: 'FLAT' | 'PER_NIGHT' | 'PER_DAY';
}

interface StoredReservation {
  readonly status: string;
  readonly source: string;
  readonly otherSource: string | null;
  readonly guest: {
    readonly firstName: string | null;
    readonly lastName: string;
    readonly email: string | null;
    readonly phone: string | null;
    readonly country: string | null;
  };
  readonly accommodation: { readonly id: number };
  readonly checkIn: string;
  readonly checkOut: string;
  readonly roomCount: number;
  readonly adults: number;
  readonly children: number;
  readonly amount: number | null;
  readonly amountIsManual: boolean;
  readonly language: string;
  readonly arrivalTime: string | null;
  readonly internalNote: string | null;
  readonly extras: readonly { readonly code: string; readonly quantity: number | null }[];
}

interface Created {
  readonly reference: string;
}

/** Photo principale de l'hébergement, telle que la fiche admin la renvoie. */
interface ReservationPhoto {
  readonly accommodation: {
    readonly nameFr: string;
    readonly photo: { readonly path: string; readonly altFr: string | null } | null;
  };
}

/** Vérifie la photo d'une fiche ou d'une ligne : adresse du site + chemin, texte FR ; rien si null. */
async function expectPhoto(scope: Locator, { accommodation }: ReservationPhoto): Promise<void> {
  const img = scope.locator('img');
  if (!accommodation.photo) {
    await expect(img).toHaveCount(0);
    return;
  }
  const alt = accommodation.photo.altFr?.trim() || `${accommodation.nameFr}, photo principale`;
  await expect(img).toHaveCount(1);
  await expect(img).toHaveAttribute('alt', alt);
  const src = (await img.getAttribute('src')) ?? '';
  expect(src.endsWith(accommodation.photo.path), src).toBe(true);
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
  // Photo de l'hébergement renvoyée par l'API, ou rien du tout (pas de cadre vide).
  const stored = await admin.json<ReservationPhoto>('GET', `/admin/reservations/${website}`);
  await expectPhoto(page.locator('.stay'), stored);
});

test('list: tabs, search kept in the address, menu badge', async () => {
  const page = pages.superadmin;
  await page.goto('/reservations');
  await expect(page.getByRole('heading', { level: 1, name: 'Réservations' })).toBeVisible();
  await expect(page.locator('a.booking', { hasText: website })).toBeVisible();
  await expect(page.locator('a.booking', { hasText: manual })).toBeVisible();
  // Vignette des cartes sur écran étroit : présente dans la ligne, montrée sous 760 px.
  const stored = await admin.json<ReservationPhoto>('GET', `/admin/reservations/${website}`);
  await expectPhoto(page.locator('a.booking', { hasText: website }), stored);
  const pending = (await admin.json<{ pendingReservations: number }>('GET', '/admin/badges'))
    .pendingReservations;
  await expect(page.locator('.side__nav .count')).toHaveText(String(pending));

  // Onglet « Expirées » : le nombre de l'API (aucune route ne fait expirer une demande à la
  // demande : la base de test peut n'en avoir aucune).
  const { counts } = await admin.json<{ counts: { EXPIRED: number } }>(
    'GET',
    '/admin/reservations?perPage=1',
  );
  const expiredTab = page.getByRole('tab', { name: /Expirées/ });
  await expect(expiredTab).toContainText(String(counts.EXPIRED));
  await expiredTab.click();
  await expect(page).toHaveURL(/\/reservations\?status=EXPIRED$/);
  if (counts.EXPIRED) {
    await expect(page.locator('a.booking .badge').first()).toHaveText('Expirée');
  } else {
    await expect(page.locator('a.booking')).toHaveCount(0);
  }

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

test('services of a website request: days prefilled, no e-mail choice sent', async () => {
  // Cas signalé : sur une demande du site en attente, l'API refusait `sendEmail` (NOT_APPLICABLE).
  const page = pages.superadmin;
  const extras = (await (await fetch(`${E2E.apiUrl}/extras`)).json()) as PublicExtra[];
  const perDay = extras.find((extra) => extra.billing === 'PER_DAY');
  expect(perDay, 'a per-day service in the seed').toBeDefined();
  await openReservation(page, website);
  await expect(page.locator('.decision')).toContainText(
    'Une demande du site ne se supprime pas : refusez-la ou annulez-la.',
  );
  await page.getByRole('button', { name: 'Modifier les services' }).click();
  const window = dialog(page, 'Services');
  await window.getByLabel(perDay!.name.fr).check();
  // Séjour de 2 nuits : jours préremplis.
  await expect(window.getByLabel('Jours')).toHaveValue('2');
  await expect(window.getByLabel('Envoyer la confirmation mise à jour au client')).toHaveCount(0);
  const sent = page.waitForRequest(
    (request) => request.method() === 'PUT' && request.url().endsWith('/extras'),
  );
  await window.getByRole('button', { name: 'Enregistrer les services' }).click();
  expect((await sent).postDataJSON()).toEqual({ extras: [{ code: perDay!.code, days: 2 }] });
  await expect(window).toBeHidden();
  await expect(page.locator('.toast')).toContainText('Services mis à jour');
  await expect(page.locator('main')).toContainText(perDay!.name.fr);
  const stored = await admin.json<StoredReservation>('GET', `/admin/reservations/${website}`);
  expect(stored.extras).toEqual([expect.objectContaining({ code: perDay!.code, quantity: 2 })]);

  // Retour à l'état de départ pour la suite (confirmation).
  await page.getByRole('button', { name: 'Modifier les services' }).click();
  await window.getByLabel(perDay!.name.fr).uncheck();
  await window.getByRole('button', { name: 'Enregistrer les services' }).click();
  await expect(window).toBeHidden();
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
  // En attente : « Refuser » aussi ; sans adresse, aucun e-mail ne part.
  await page.getByRole('button', { name: 'Refuser', exact: true }).click();
  const decline = dialog(page, 'Refuser la réservation de Ousmane Ba');
  await expect(decline).toContainText(
    "Le client n'a pas d'adresse e-mail : aucun e-mail ne partira.",
  );
  await expect(decline.getByRole('button', { name: 'Refuser sans e-mail' })).toBeVisible();
  await decline.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(decline).toBeHidden();

  await page.locator('.decision').getByRole('button', { name: 'Annuler', exact: true }).click();
  const cancel = dialog(page, 'Annuler le séjour de Ousmane Ba ?');
  await expect(cancel).toContainText(
    "Le client n'a pas d'adresse e-mail : aucun e-mail ne partira.",
  );
  await expect(cancel.getByLabel("Envoyer l'e-mail au client")).toHaveCount(0);
  await cancel.getByRole('button', { name: 'Annuler le séjour sans e-mail' }).click();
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

test('cancel a confirmed website stay with the e-mail read and edited', async () => {
  test.setTimeout(120_000);
  const page = pages.superadmin;
  // La demande du site, refusée plus haut, est remise en attente puis confirmée sans e-mail.
  await admin.request('POST', `/admin/reservations/${website}/reset-to-pending`, {});
  await admin.request('POST', `/admin/reservations/${website}/confirm`, { sendEmail: false });
  await openReservation(page, website);
  await expect(page.locator('.detail__meta .badge')).toHaveText('Confirmée');
  await page.getByRole('button', { name: 'Annuler le séjour' }).click();
  const window = dialog(page, 'Annuler le séjour de Aminata Diop ?');
  await expect(window).toContainText(GUEST.email);
  await expect(window.getByLabel("Envoyer l'e-mail au client")).toBeChecked();
  await expect(window.getByLabel('Objet')).toHaveValue(new RegExp(website));
  const subject = `Annulation ${website} (relue)`;
  await window.getByLabel('Objet').fill(subject);
  const body = window.getByLabel('Message');
  await body.fill(
    `${await body.inputValue()}\n\nAu plaisir de vous accueillir une autre fois (test).`,
  );
  const since = new Date();
  await window.getByRole('button', { name: 'Annuler le séjour et envoyer' }).click();
  await expect(window).toBeHidden({ timeout: SENT_EMAIL_TIMEOUT });
  await expect(page.locator('.toast')).toContainText(
    'Séjour annulé · dates libérées · e-mail envoyé au client',
  );
  await expect(page.locator('.detail__meta .badge')).toHaveText('Annulée');
  const mail = await waitForMail(GUEST.email, subject, since);
  expect(mail.Text).toContain('Au plaisir de vous accueillir une autre fois (test).');
});

test('cancel a confirmed manual entry: e-mail unchecked by default', async () => {
  const page = pages.superadmin;
  const reference = (
    await admin.json<Created>('POST', '/admin/reservations', {
      accommodationId: room.id,
      checkIn: '2027-08-09',
      checkOut: '2027-08-11',
      roomCount: 1,
      adults: 1,
      children: 0,
      guest: { lastName: 'Sarr', firstName: 'Mariama', email: uniqueEmail('mariama.sarr') },
      source: 'PHONE',
      status: 'CONFIRMED',
      language: 'fr',
    })
  ).reference;
  await openReservation(page, reference);
  await page.getByRole('button', { name: 'Annuler le séjour' }).click();
  const window = dialog(page, 'Annuler le séjour de Mariama Sarr ?');
  await expect(window.getByLabel("Envoyer l'e-mail au client")).not.toBeChecked();
  await expect(window.getByLabel('Objet')).toHaveCount(0);
  const sent = page.waitForRequest(
    (request) => request.method() === 'POST' && request.url().endsWith('/cancel'),
  );
  await window.getByRole('button', { name: 'Annuler le séjour sans e-mail' }).click();
  expect((await sent).postDataJSON()).toEqual({ sendEmail: false });
  await expect(window).toBeHidden();
  await expect(page.locator('.toast')).toHaveText('Séjour annulé · dates libérées');
  await expect(page.locator('.detail__meta .badge')).toHaveText('Annulée');
  await admin.request('DELETE', `/admin/reservations/${reference}`);
});

test('complete manual entry with every field, stored as typed', async () => {
  test.setTimeout(120_000);
  const page = pages.superadmin;
  const family =
    accommodations.find(
      (item) =>
        item.isPublished &&
        (item.maxAdults ?? 0) >= 2 &&
        (item.maxChildren ?? 0) >= 1 &&
        (item.minimumNights ?? 1) <= 3 &&
        item.nightlyRate != null,
    ) ?? room;
  const email = uniqueEmail('ndeye.sall');
  await page.goto('/reservations');
  await page.getByRole('button', { name: /Nouvelle réservation/ }).click();
  const window = dialog(page, 'Nouvelle réservation');
  // Avant le choix : de 1 au plus grand stock de GET /admin/accommodations/options.
  const options = await admin.json<{ stock: number; category: string }[]>(
    'GET',
    '/admin/accommodations/options',
  );
  // La catégorie (chambre ou studio) vient de cette même liste.
  expect(options.every(({ category }) => category === 'ROOM' || category === 'STUDIO')).toBe(true);
  const largest = Math.max(...options.map(({ stock }) => stock));
  await expect(window.getByLabel('Chambres').locator('option')).toHaveCount(largest);
  await window.getByLabel('Hébergement').selectOption({ label: family.nameFr });
  await expect(window.getByLabel(roomsLabel(family)).locator('option')).toHaveCount(
    family.stock ?? 1,
  );
  await window.getByLabel('Arrivée', { exact: true }).fill('2027-07-01');
  await window.getByLabel('Départ', { exact: true }).fill('2027-07-04');
  await window.getByLabel('Provenance').selectOption({ label: 'Autre' });
  await window.getByLabel('Préciser').fill('Agence de voyage Teranga');
  await window.getByLabel('Statut').selectOption({ label: 'En attente (option)' });
  await window.getByLabel(roomsLabel(family)).selectOption('1');
  await window.getByLabel('Adultes').selectOption('2');
  const children = family.maxChildren && family.maxChildren >= 1 ? 1 : 0;
  await window.getByLabel('Enfants').selectOption(String(children));
  await window.getByLabel('Nom du client').fill('Sall');
  await window.getByLabel('Prénom (facultatif)').fill('Ndèye');
  await window.getByLabel('Téléphone / WhatsApp').fill('+221 76 000 00 00');
  await window.getByLabel('E-mail (facultatif)').fill(email);
  await window.getByLabel('Pays (facultatif)').fill('Sénégal');
  await window.getByLabel('Langue des e-mails').selectOption({ label: 'Anglais' });
  await window.getByLabel("Heure d'arrivée (facultatif)").fill('Vers 15 h');
  // Le devis de l'API s'affiche dans le champ ; un montant tapé le remplace et part seul.
  await expect(window.getByLabel('Montant (FCFA)')).toHaveValue(/^[\d\s]+$/);
  await window.getByLabel('Montant (FCFA)').fill('180 000');
  await window.getByLabel('Note interne (facultatif)').fill('Acompte attendu par Wave.');
  await window.getByRole('button', { name: 'Enregistrer la réservation' }).click();
  await expect(page).toHaveURL(/\/reservations\/RY-\d+$/);
  const reference = page.url().split('/').pop()!;
  await expect(page.locator('.detail__meta .badge')).toHaveText('En attente');
  await expect(page.locator('main')).toContainText('Via Agence de voyage Teranga');
  await expect(page.locator('main')).toContainText('180\u00a0000\u00a0FCFA');
  await expect(page.locator('main')).toContainText('Saisi à la main');
  await expect(page.locator('#note')).toHaveValue('Acompte attendu par Wave.');

  const stored = await admin.json<StoredReservation>('GET', `/admin/reservations/${reference}`);
  expect(stored).toMatchObject({
    status: 'PENDING',
    source: 'OTHER',
    otherSource: 'Agence de voyage Teranga',
    guest: {
      firstName: 'Ndèye',
      lastName: 'Sall',
      email,
      phone: '+221 76 000 00 00',
      country: 'Sénégal',
    },
    accommodation: { id: family.id },
    checkIn: '2027-07-01',
    checkOut: '2027-07-04',
    roomCount: 1,
    adults: 2,
    children,
    amount: 180000,
    amountIsManual: true,
    language: 'en',
    arrivalTime: 'Vers 15 h',
    internalNote: 'Acompte attendu par Wave.',
  });

  // Saisie en attente avec une adresse : refus comme une demande du site (motif, aperçu de
  // l'e-mail), mais case « Envoyer l'e-mail au client » décochée par défaut.
  await page.getByRole('button', { name: 'Refuser', exact: true }).click();
  const decline = dialog(page, 'Refuser la réservation de Ndèye Sall');
  await expect(decline).toContainText('E-mail au client · anglais');
  await expect(decline.getByLabel("Envoyer l'e-mail au client")).not.toBeChecked();
  await decline
    .getByLabel('Motif')
    .selectOption({ label: 'Dates non disponibles (travaux, fermeture)' });
  await decline.getByLabel("Envoyer l'e-mail au client").check();
  await expect(decline.getByLabel('Objet')).not.toHaveValue('');
  await expect(decline.getByLabel('Message')).not.toHaveValue('');
  await decline.getByLabel("Envoyer l'e-mail au client").uncheck();
  await decline.getByRole('button', { name: 'Refuser sans e-mail' }).click();
  await expect(decline).toBeHidden();
  await expect(page.locator('.detail__meta .badge')).toHaveText('Refusée');
  expect(
    (await admin.json<StoredReservation>('GET', `/admin/reservations/${reference}`)).status,
  ).toBe('DECLINED');
});

test('new reservation, quote in the amount, change, and unavailability alone', async () => {
  test.setTimeout(120_000);
  const page = pages.superadmin;
  await page.goto('/reservations');
  await page.getByRole('button', { name: /Nouvelle réservation/ }).click();
  const window = dialog(page, 'Nouvelle réservation');
  // Plus d'onglets : « Nouvelle réservation » n'ouvre que la réservation.
  await expect(window.getByRole('tab')).toHaveCount(0);
  await window.getByLabel('Hébergement').selectOption({ label: room.nameFr });
  // Chambres : de 1 au stock de l'hébergement (GET /admin/accommodations/options).
  // (Le nom accessible de la liste comprend le choix en cours : « Chambres 1 ».)
  await expect(window.locator('label[for="form-roomCount"] .lbl')).toHaveText(roomsLabel(room));
  await expect(window.locator('#form-roomCount option')).toHaveCount(room.stock ?? 1);
  await window.getByLabel('Arrivée', { exact: true }).fill('2027-08-02');
  await window.getByLabel('Départ', { exact: true }).fill('2027-08-04');
  // Devis public dans le champ Montant, 400 ms après la dernière saisie ; non envoyé.
  await expect(window.getByLabel('Montant (FCFA)')).toHaveValue(/^[\d\s]+$/);
  await expect(window.locator('#form-amount-hint')).toHaveCount(0);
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
  await edit.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(edit).toBeHidden();
  await expect(page.locator('main')).toContainText('99 000 FCFA');
  await expect(page.locator('main')).toContainText('Saisi à la main');
  await expect(page.locator('main')).toContainText('2 adultes');

  // « Rendre indisponible » (Disponibilités) n'ouvre que l'indisponibilité.
  await page.goto('/availability');
  await page.getByRole('button', { name: 'Rendre indisponible', exact: true }).click();
  const unavailable = dialog(page, 'Rendre indisponible');
  await expect(unavailable.getByRole('tab')).toHaveCount(0);
  await expect(unavailable.getByLabel('Nom du client')).toHaveCount(0);
  // Options en nombres seuls ; le libellé dit « chambres » ou « studios » selon l'hébergement.
  const concerned = (studio: boolean) =>
    unavailable.getByLabel(
      studio ? 'Nombre de studios concernés' : 'Nombre de chambres concernées',
    );
  await expect(concerned(false).locator('option').first()).toHaveText('1');
  const studio = accommodations.find((item) => item.isPublished && item.category === 'STUDIO');
  if (studio) {
    await unavailable.getByLabel('Hébergement').selectOption({ label: studio.nameFr });
    await expect(concerned(true).locator('option')).toHaveText(['1']);
  }
  await unavailable.getByLabel('Hébergement').selectOption({ label: room.nameFr });
  await expect(concerned(room.category === 'STUDIO').locator('option')).toHaveCount(
    room.stock ?? 1,
  );
  await unavailable.getByLabel('Du (1re nuit)').fill('2027-06-01');
  await unavailable.getByLabel('Au (réouverture)').fill('2027-06-03');
  await unavailable.getByLabel('Motif').selectOption({ label: 'Entretien' });
  await unavailable.getByRole('button', { name: 'Rendre indisponible' }).click();
  await expect(page.locator('.toast')).toContainText(
    `${room.nameFr} indisponible du 1 juin au 3 juin`,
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
