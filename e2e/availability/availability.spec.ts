/**
 * Écran Disponibilités sur l'API de test (base rysara_verif), avec de vraies données :
 * - grille de 30 nuits à partir de `?from=`, flèches ±30 nuits, entrée du menu ;
 * - actions en un clic : une chambre vendue ailleurs (le chiffre baisse), « + » la remet en vente,
 *   « Réservable / Fermé » ferme puis rouvre la nuit ; chaque fois vérifié dans l'API ;
 * - détail d'une nuit : réservation confirmée avec lien vers sa fiche ;
 * - « Chambres prises par type » : nombre total de chambres prises enregistré en une fois ;
 * - indisponibilité : créée depuis le détail d'une nuit, retrouvée dans « Ce mois-ci », modifiée,
 *   puis levée (confirmation dans la fenêtre) ;
 * - « Tout le mois » : la liste complète au-delà de 5 éléments ;
 * - personne avec availability.view seulement : lecture seule, sans noms de clients.
 *
 * Tout passe par l'API de test. Données en @example.com, nuits en mai 2027.
 */
import { Browser, BrowserContext, Page } from '@playwright/test';
import { ApiSession } from '../support/api-session';
import { SUPERADMIN, loginAs, superadminPassword, uniqueEmail } from '../support/auth';
import { E2E } from '../support/env';
import { PageProblems, expect, test, watchContext } from '../support/fixtures';
import { Account, createAccount } from '../support/team';
import { VIEWPORTS } from '../support/viewports';

test.describe.configure({ mode: 'serial' });

interface AdminAccommodation {
  readonly id: number;
  readonly slug: string;
  readonly nameFr: string;
  readonly isPublished: boolean;
  readonly stock?: number;
}

interface Night {
  readonly night: string;
  readonly freeRooms: number;
  readonly booked: number;
  readonly soldElsewhere: number;
  readonly maintenance: number;
  readonly closed: boolean;
}

interface Grid {
  readonly accommodations: readonly { id: number; nights: readonly Night[] }[];
}

interface Batch {
  readonly batchId: string;
  readonly type: string;
  readonly from: string;
  readonly to: string;
  readonly reason: string | null;
  readonly accommodations: readonly { id: number }[];
}

/** Première nuit affichée (un samedi) : toutes les nuits des tests sont dans ce mois. */
const FROM = '2027-05-01';
const GUEST = { lastName: 'Diop', firstName: 'Aminata', email: uniqueEmail('aminata.diop') };

let admin: ApiSession;
let room: AdminAccommodation;
let reference: string;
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

/** Une nuit de la chambre, lue dans l'API. */
async function night(date: string): Promise<Night> {
  const grid = await admin.json<Grid>(
    'GET',
    `/admin/availability?from=${date}&to=${nextDay(date)}`,
  );
  return grid.accommodations.find(({ id }) => id === room.id)!.nights[0]!;
}

function nextDay(iso: string): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Boutons d'une case, par leur libellé (« Chambre … · nuit du lun. 3 mai 2027 · … »). */
function cellButton(page: Page, label: string, rest: string) {
  return page.getByRole('button', {
    name: new RegExp(`^${escape(room.nameFr)} · nuit du ${escape(label)} · ${rest}`),
  });
}

/** Pastille « Réservations » d'une nuit (ouvre son détail). */
function pill(page: Page, label: string, rest: string) {
  return page.getByRole('button', {
    name: new RegExp(`^${escape(room.nameFr)} · nuit du ${escape(label)} · ${rest}`),
  });
}

function dialog(page: Page, name: string | RegExp) {
  return page.getByRole('dialog', { name });
}

async function openGrid(page: Page): Promise<void> {
  await page.goto(`/availability?from=${FROM}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Disponibilités' })).toBeVisible();
  await expect(page.locator('.bk-tt__name', { hasText: room.nameFr })).toBeVisible();
}

test.beforeAll(async ({ browser }, testInfo) => {
  testInfo.setTimeout(300_000);
  admin = new ApiSession(SUPERADMIN.email, superadminPassword());
  const accommodations = await admin.json<AdminAccommodation[]>('GET', '/admin/accommodations');
  room = accommodations.find((item) => item.isPublished && (item.stock ?? 1) >= 3)!;
  expect(room, 'a published accommodation with 3 rooms or more in the seed').toBeDefined();

  reference = (
    await admin.json<{ reference: string }>('POST', '/admin/reservations', {
      accommodationId: room.id,
      checkIn: '2027-05-10',
      checkOut: '2027-05-12',
      roomCount: 1,
      adults: 2,
      children: 0,
      guest: { ...GUEST, phone: '+221 70 000 00 00' },
      source: 'PHONE',
      status: 'CONFIRMED',
      language: 'fr',
    })
  ).reference;

  reader = await createAccount(
    admin,
    {
      firstName: 'Ibrahima',
      lastName: 'Fall',
      email: uniqueEmail('ibrahima.fall'),
      permissions: ['availability.view'],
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

test('grid: 30 nights, arrows kept in the address, menu entry', async () => {
  const page = pages.superadmin;
  await page.goto('/reservations');
  await page.locator('.side__nav').getByRole('link', { name: 'Disponibilités' }).click();
  await expect(page).toHaveURL(/\/availability$/);
  await expect(page).toHaveTitle('Disponibilités · Back-office Rysara');

  await openGrid(page);
  await expect(page.locator('.bk-range')).toHaveText('1 mai 2027 – 30 mai 2027');
  await expect(page.locator('.bk-days .bk-d')).toHaveCount(30);
  await expect(page.getByRole('button', { name: "Aujourd'hui" })).toBeVisible();
  await page.getByRole('button', { name: '30 nuits suivantes' }).click();
  await expect(page).toHaveURL(/from=2027-05-31$/);
  await expect(page.locator('.bk-range')).toHaveText('31 mai 2027 – 29 juin 2027');
  await page.getByRole('button', { name: '30 nuits précédentes' }).click();
  await expect(page).toHaveURL(/from=2027-05-01$/);
});

test('one click: sell a room elsewhere, put it back, close and reopen a night', async () => {
  const page = pages.superadmin;
  await openGrid(page);
  const stock = room.stock ?? 1;
  const sell = cellButton(page, 'lun. 3 mai 2027', `${stock} à vendre sur ${stock}`);
  await sell.click();
  await expect(cellButton(page, 'lun. 3 mai 2027', `${stock - 1} à vendre`)).toBeVisible();
  await expect(page.locator('.toast')).toContainText(
    `${room.nameFr} · 3 mai : ${stock - 1} à vendre`,
  );
  expect((await night('2027-05-03')).soldElsewhere).toBe(1);

  await page
    .getByRole('button', {
      name: `Remettre une chambre en vente · ${room.nameFr} · nuit du lun. 3 mai 2027`,
    })
    .click();
  await expect(cellButton(page, 'lun. 3 mai 2027', `${stock} à vendre`)).toBeVisible();
  expect((await night('2027-05-03')).soldElsewhere).toBe(0);

  await cellButton(page, 'mar. 4 mai 2027', 'réservable').click();
  await expect(cellButton(page, 'mar. 4 mai 2027', 'fermé à la vente')).toBeVisible();
  expect((await night('2027-05-04')).closed).toBe(true);
  await cellButton(page, 'mar. 4 mai 2027', 'fermé à la vente').click();
  await expect(cellButton(page, 'mar. 4 mai 2027', 'réservable')).toBeVisible();
  expect((await night('2027-05-04')).closed).toBe(false);
});

test('night detail: the reservation links to its fiche', async () => {
  const page = pages.superadmin;
  await openGrid(page);
  await pill(page, 'lun. 10 mai 2027', '1 chambre réservée').click();
  const detail = dialog(page, room.nameFr);
  await expect(detail).toBeVisible();
  await expect(detail).toContainText('Nuit du lundi 10 mai 2027');
  await expect(detail.getByRole('link', { name: /Aminata Diop/ })).toHaveAttribute(
    'href',
    `/reservations/${reference}`,
  );
  await detail.getByRole('link', { name: /Aminata Diop/ }).click();
  await expect(page).toHaveURL(new RegExp(`/reservations/${reference}$`));
});

test('rooms taken per type: one save for the period', async () => {
  const page = pages.superadmin;
  await openGrid(page);
  await page.getByRole('button', { name: 'Chambres prises par type' }).click();
  const window = dialog(page, 'Chambres prises par type');
  await window.getByLabel('Période · du').fill('2027-05-17');
  await window.getByLabel('Au (fin)').fill('2027-05-19');
  await window.getByLabel('Au (fin)').dispatchEvent('change');
  await expect(window).toContainText('2 nuits · du 17 mai au 19 mai');
  await window.getByLabel('Réservé sur').selectOption({ label: 'WhatsApp' });
  await window.getByRole('button', { name: `Une chambre prise de plus : ${room.nameFr}` }).click();
  await window.getByRole('button', { name: `Une chambre prise de plus : ${room.nameFr}` }).click();
  await window.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(window).toBeHidden();
  await expect(page.locator('.toast')).toContainText(`${room.nameFr} : 2 chambres prises, 2 nuits`);
  for (const date of ['2027-05-17', '2027-05-18']) {
    expect((await night(date)).soldElsewhere).toBe(2);
  }
});

test('unavailability: created from a night, found in the month, edited, lifted', async () => {
  const page = pages.superadmin;
  await openGrid(page);
  // Une nuit sans réservation : le détail s'ouvre par une vente ailleurs (pastille).
  await cellButton(page, 'ven. 21 mai 2027', `${room.stock} à vendre`).click();
  await pill(page, 'ven. 21 mai 2027', '1 chambre réservée').click();
  const detail = dialog(page, room.nameFr);
  await expect(detail).toContainText('Nuit du vendredi 21 mai 2027');
  await detail.getByRole('button', { name: 'Rendre indisponible' }).click();

  const form = dialog(page, 'Rendre indisponible');
  await expect(form.getByLabel('Hébergement')).toHaveValue(/.+/);
  await expect(form.getByLabel('Du (1re nuit)')).toHaveValue('2027-05-21');
  await form.getByLabel('Au (réouverture)').fill('2027-05-23');
  await form.getByLabel('Motif').selectOption({ label: 'Entretien' });
  await form.getByLabel('Note interne (facultatif)').fill('Climatisation');
  await form.getByRole('button', { name: 'Rendre indisponible' }).click();
  await expect(form).toBeHidden();
  expect((await night('2027-05-22')).maintenance).toBe(1);

  const batches = await admin.json<Batch[]>(
    'GET',
    `/admin/availability/batches?type=MAINTENANCE&accommodationId=${room.id}`,
  );
  const batch = batches.find((item) => item.from === '2027-05-21')!;
  expect(batch).toMatchObject({ to: '2027-05-23', reason: 'UPKEEP' });

  const month = page.locator('section.month');
  await expect(month.getByRole('heading', { name: 'Ce mois-ci · mai 2027' })).toBeVisible();
  const item = month.getByRole('button', { name: /Indisponible.*Entretien/ });
  await item.click();
  const edit = dialog(page, "Modifier l'indisponibilité");
  await expect(edit.getByLabel('Note interne (facultatif)')).toHaveValue('Climatisation');
  await edit.getByLabel('Au (réouverture)').fill('2027-05-24');
  await edit.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(edit).toBeHidden();
  await expect(page.locator('.toast')).toHaveText('Indisponibilité modifiée');
  expect((await admin.json<Batch>('GET', `/admin/availability/batches/${batch.batchId}`)).to).toBe(
    '2027-05-24',
  );

  await month.getByRole('button', { name: /Indisponible.*Entretien/ }).click();
  await edit.getByRole('button', { name: "Lever l'indisponibilité" }).click();
  const lift = dialog(page, "Lever l'indisponibilité");
  await expect(lift).toContainText(
    'Toutes les nuits de cette indisponibilité redeviennent libres.',
  );
  await lift.getByRole('button', { name: 'Lever' }).click();
  await expect(lift).toBeHidden();
  await expect(page.locator('.toast')).toHaveText('Indisponibilité levée');
  const gone = await admin.request('GET', `/admin/availability/batches/${batch.batchId}`);
  expect(gone.status).toBe(404);
  expect((await night('2027-05-22')).maintenance).toBe(0);
});

test('whole month: the list goes beyond the first five', async () => {
  const page = pages.superadmin;
  for (const day of ['05', '06', '07', '08', '09']) {
    await admin.json('POST', '/admin/availability/changes', {
      action: 'SELL_ELSEWHERE',
      accommodationIds: [room.id],
      from: `2027-05-${day}`,
      to: nextDay(`2027-05-${day}`),
      source: 'AIRBNB',
    });
  }
  await openGrid(page);
  const month = page.locator('section.month');
  await expect(month.locator('ry-month-list li')).toHaveCount(5);
  const more = month.getByRole('button', { name: /^Voir les \d+ du mois$/ });
  const total = Number((await more.textContent())!.match(/\d+/)![0]);
  expect(total).toBeGreaterThan(5);
  await more.click();
  const all = dialog(page, 'Tout le mois · mai 2027');
  await expect(all.locator('li')).toHaveCount(total);
  await expect(all).toContainText('Airbnb');
  await page.keyboard.press('Escape');
  await expect(all).toBeHidden();
});

test('availability.view only: read-only grid, no guest names', async () => {
  const page = pages.reader;
  await openGrid(page);
  await expect(page.getByText('Consultation seulement')).toBeVisible();
  await expect(page.locator('.bk-nb:enabled, .bk-st:enabled, .bk-plus')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Modifications multiples' })).toHaveCount(0);
  await expect(page.locator('section.add')).toHaveCount(0);
  await expect(page.locator('section.month')).not.toContainText('Aminata Diop');
  await pill(page, 'lun. 10 mai 2027', '1 chambre réservée').click();
  const detail = dialog(page, room.nameFr);
  await expect(detail).toContainText(
    "Les réservations ne s'affichent qu'avec une permission sur les réservations.",
  );
  await expect(detail.getByRole('button', { name: 'Rendre indisponible' })).toHaveCount(0);
  // Pas d'accès aux réservations : « Accès refusé » à la même adresse (skipLocationChange).
  await page.goto(`/reservations/${reference}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Accès refusé' })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/reservations/${reference}$`));
});
