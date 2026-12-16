/**
 * Tableau de bord sur l'API de test (base rysara_verif), avec de vraies données :
 * - accueil : qui a dashboard.view arrive sur le tableau de bord, en tête du menu ; les autres
 *   gardent leur premier écran permis et le tableau de bord leur est refusé ;
 * - chiffres : ceux de `GET /admin/dashboard`, tels quels (aucun calcul dans le back-office) ;
 * - « À traiter » : « Ouvrir » mène à la fiche ; « Confirmer » ouvre la fiche, fenêtre de
 *   confirmation ouverte, et la demande confirmée quitte la liste au retour ;
 * - arrivées : celle du jour en tête (bloc de date, sans étiquette), lien vers sa fiche ;
 * - messages non lus : un message envoyé par le formulaire public apparaît, lien vers le message ;
 * - grille de la semaine : 7 cases par hébergement, un clic ouvre Disponibilités à cette nuit ;
 * - blocs masqués sans leur permission (réservations en lecture seule : ni messages, ni grille,
 *   ni « Confirmer », ni « + Nouvelle réservation ») ;
 * - relu au retour sur l'onglet.
 *
 * Données créées pour le test (saisies manuelles, message) puis supprimées. Données en
 * @example.com.
 */
import { Browser, BrowserContext, Page } from '@playwright/test';
import { ApiSession } from '../support/api-session';
import { SUPERADMIN, loginAs, superadminPassword, uniqueEmail } from '../support/auth';
import { E2E } from '../support/env';
import { PageProblems, expect, test, watchContext } from '../support/fixtures';
import { Account, createAccount } from '../support/team';
import { VIEWPORTS } from '../support/viewports';

test.describe.configure({ mode: 'serial' });

interface DashboardCounts {
  readonly pendingReservations: number | null;
  readonly arrivals: number | null;
  readonly upcomingStays: number | null;
  readonly unreadMessages: number | null;
}

interface Dashboard {
  readonly today: string;
  readonly week: { readonly from: string; readonly to: string };
  readonly counts: DashboardCounts;
  readonly weekGrid: { readonly accommodations: readonly unknown[] } | null;
}

interface GridNight {
  readonly night: string;
  readonly freeRooms: number;
}

interface Grid {
  readonly accommodations: readonly {
    readonly id: number;
    readonly nameFr: string;
    readonly nights: readonly GridNight[];
  }[];
}

interface Created {
  readonly reference: string;
}

let admin: ApiSession;
let today: string;
let arrival: string;
let pending: string;
let messageId: number | null = null;
let reader: Account;
let outsider: Account;
const MESSAGE_EMAIL = uniqueEmail('khadija.sy');
const pages = {} as Record<'superadmin' | 'reader' | 'outsider', Page>;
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

function plusDays(iso: string, days: number): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function read(): Promise<Dashboard> {
  return admin.json<Dashboard>('GET', '/admin/dashboard');
}

function manual(accommodationId: number, status: 'PENDING' | 'CONFIRMED', lastName: string) {
  return admin.json<Created>('POST', '/admin/reservations', {
    accommodationId,
    checkIn: today,
    checkOut: plusDays(today, 1),
    roomCount: 1,
    adults: 1,
    children: 0,
    guest: { lastName, firstName: 'Test', email: null, phone: '+221 77 000 00 00' },
    source: 'PHONE',
    status,
    language: 'fr',
  });
}

async function openDashboard(page: Page): Promise<void> {
  await page.goto('/dashboard');
  await expect(page.getByRole('heading', { level: 1, name: 'Bonjour' })).toBeVisible();
}

test.beforeAll(async ({ browser }, testInfo) => {
  testInfo.setTimeout(300_000);
  admin = new ApiSession(SUPERADMIN.email, superadminPassword());
  today = (await read()).today;

  // Deux chambres libres ce soir : une arrivée confirmée, une demande en attente à confirmer.
  const grid = await admin.json<Grid>(
    'GET',
    `/admin/availability?from=${today}&to=${plusDays(today, 1)}`,
  );
  const free = grid.accommodations.flatMap((item) =>
    Array.from({ length: Math.min(2, item.nights[0]?.freeRooms ?? 0) }, () => item.id),
  );
  expect(free.length, 'two free rooms tonight in rysara_verif').toBeGreaterThanOrEqual(2);
  arrival = (await manual(free[0]!, 'CONFIRMED', 'Arrivee')).reference;
  pending = (await manual(free[1]!, 'PENDING', 'Attente')).reference;

  // Message non lu, comme le formulaire « Contact » du site.
  const response = await fetch(`${E2E.apiUrl}/messages`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      fullName: 'Khadija Sy',
      email: MESSAGE_EMAIL,
      subject: 'STAY',
      body: 'Bonjour, avez-vous une chambre libre ce week-end ?',
      language: 'fr',
    }),
  });
  expect(response.status, `POST /messages: ${await response.clone().text()}`).toBe(201);
  const list = await admin.json<{ items: { id: number }[] }>(
    'GET',
    `/admin/messages?q=${encodeURIComponent(MESSAGE_EMAIL)}`,
  );
  messageId = list.items[0]?.id ?? null;

  reader = await createAccount(
    admin,
    {
      firstName: 'Mame',
      lastName: 'Diouf',
      email: uniqueEmail('mame.diouf'),
      permissions: ['dashboard.view', 'reservations.view'],
    },
    true,
  );
  outsider = await createAccount(
    admin,
    {
      firstName: 'Pape',
      lastName: 'Gueye',
      email: uniqueEmail('pape.gueye'),
      permissions: ['reservations.view'],
    },
    true,
  );
  pages.superadmin = await openBrowser(browser, SUPERADMIN.email, superadminPassword());
  pages.reader = await openBrowser(browser, reader.email, reader.password!);
  pages.outsider = await openBrowser(browser, outsider.email, outsider.password!);
});

test.afterAll(async () => {
  // Remise en état : saisies manuelles annulées puis supprimées, message supprimé.
  for (const reference of [arrival, pending].filter(Boolean)) {
    await admin.request('POST', `/admin/reservations/${reference}/cancel`, { sendEmail: false });
    await admin.request('DELETE', `/admin/reservations/${reference}`);
  }
  if (messageId !== null) {
    await admin.request('DELETE', `/admin/messages/${messageId}`);
  }
  await Promise.all(contexts.map((context) => context.close()));
  expect(problems.cspViolations, 'CSP violations').toEqual([]);
  expect(problems.pageErrors, 'uncaught page errors').toEqual([]);
});

test('home of dashboard.view, first in the menu, figures of the API', async () => {
  const page = pages.superadmin;
  await page.goto('/');
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page).toHaveTitle('Tableau de bord · Back-office Rysara');
  await expect(page.locator('.side__nav a').first()).toHaveText(/Tableau de bord/);

  const dashboard = await read();
  const counts = dashboard.counts;
  await expect(page.locator('[data-kpi="pending"] .kpi__value')).toHaveText(
    String(counts.pendingReservations),
  );
  await expect(page.locator('[data-kpi="arrivals"] .kpi__value')).toHaveText(
    String(counts.arrivals),
  );
  await expect(page.locator('[data-kpi="upcoming"] .kpi__value')).toHaveText(
    String(counts.upcomingStays),
  );
  await expect(page.locator('[data-kpi="unread"] .kpi__value')).toHaveText(
    String(counts.unreadMessages),
  );
  await page.locator('[data-kpi="pending"]').click();
  await expect(page).toHaveURL(/\/reservations\?status=PENDING$/);
});

test('« À traiter »: open, then confirm with the window already open', async () => {
  const page = pages.superadmin;
  await openDashboard(page);
  const row = page.locator('.todo', { hasText: pending });
  await expect(row).toBeVisible();
  await row.getByRole('link', { name: /^Ouvrir/ }).click();
  await expect(page).toHaveURL(new RegExp(`/reservations/${pending}$`));
  await expect(page.locator('.detail__meta')).toContainText(pending);

  await openDashboard(page);
  const before = (await read()).counts.pendingReservations ?? 0;
  await page
    .locator('.todo', { hasText: pending })
    .getByRole('link', { name: /^Confirmer/ })
    .click();
  const dialog = page.getByRole('dialog', { name: /^Confirmer le séjour de/ });
  await expect(dialog).toBeVisible();
  // L'action est retirée de l'adresse : la fenêtre ne se rouvre pas au retour.
  await expect(page).toHaveURL(new RegExp(`/reservations/${pending}$`));
  await dialog.locator('button[type="submit"]').click();
  await expect(page.locator('.toast')).toContainText('Réservation confirmée');

  await page.goBack();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.locator('.todo', { hasText: pending })).toHaveCount(0);
  await expect(page.locator('[data-kpi="pending"] .kpi__value')).toHaveText(String(before - 1));
});

test("arrivals: today's first, marked, linked to the fiche", async () => {
  const page = pages.superadmin;
  await openDashboard(page);
  const first = page.locator('a.arrival').first();
  await expect(first).toHaveClass(/is-today/);
  const row = page.locator('a.arrival', { hasText: 'Test Arrivee' });
  await expect(row.locator('.arrival__tag')).toHaveCount(0);
  await expect(row).toContainText("(arrivée aujourd'hui)");
  await expect(row).toContainText('Via Téléphone');
  await expect(row).not.toContainText('NaN');
  await row.click();
  await expect(page).toHaveURL(new RegExp(`/reservations/${arrival}$`));
});

test('unread messages: the new one is listed and opens', async () => {
  test.skip(messageId === null, 'message not found in the API');
  const page = pages.superadmin;
  await openDashboard(page);
  const counts = (await read()).counts;
  await expect(page.locator('#dash-messages + .lbl')).toHaveText(
    `${counts.unreadMessages} ${counts.unreadMessages === 1 ? 'non lu' : 'non lus'}`,
  );
  const row = page.locator('a.message', { hasText: 'Khadija Sy' });
  await expect(row).toBeVisible();
  await row.click();
  await expect(page).toHaveURL(new RegExp(`/messages/${messageId}$`));
});

test('week grid: 7 cells per accommodation, a click opens the availability at that night', async () => {
  const page = pages.superadmin;
  await openDashboard(page);
  const dashboard = await read();
  const rows = dashboard.weekGrid?.accommodations.length ?? 0;
  await expect(page.locator('a.cell')).toHaveCount(rows * 7);
  await expect(page.locator('.week__day.is-today')).toHaveCount(1);
  const cell = page.locator('a.cell').nth(3);
  const night = plusDays(dashboard.week.from, 3);
  await expect(cell).toHaveAttribute('aria-label', /nuit du/);
  await cell.click();
  await expect(page).toHaveURL(new RegExp(`/availability\\?from=${night}$`));
  await expect(page.getByRole('heading', { level: 1, name: 'Disponibilités' })).toBeVisible();
});

test('reservations read-only: blocks without permission hidden, no action', async () => {
  const page = pages.reader;
  await page.goto('/');
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.locator('.kpi')).toHaveCount(3);
  await expect(page.locator('[data-kpi="unread"]')).toHaveCount(0);
  await expect(page.locator('#dash-messages')).toHaveCount(0);
  await expect(page.locator('#dash-week')).toHaveCount(0);
  // Pas d'accès aux disponibilités : l'indicateur « Arrivées » n'est pas un lien.
  await expect(page.locator('div.kpi[data-kpi="arrivals"]')).toHaveCount(1);
  await expect(page.getByRole('link', { name: /^Confirmer/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '+ Nouvelle réservation' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Voir les réservations' })).toBeVisible();
});

test('without dashboard.view: first permitted screen, dashboard refused', async () => {
  const page = pages.outsider;
  await page.goto('/');
  await expect(page).toHaveURL(/\/reservations$/);
  await expect(
    page.locator('.side__nav').getByRole('link', { name: 'Tableau de bord' }),
  ).toHaveCount(0);
  await page.goto('/dashboard');
  await expect(page.getByRole('heading', { name: 'Accès refusé' })).toBeVisible();
});

test('read again on return to the tab', async () => {
  const page = pages.superadmin;
  await openDashboard(page);
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    // Plus d'une minute après la dernière lecture.
    const now = Date.now.bind(Date);
    Date.now = () => now() + 120_000;
  });
  const reading = page.waitForRequest(
    (request) => request.method() === 'GET' && request.url().endsWith('/admin/dashboard'),
  );
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await reading;
  await expect(page.locator('.kpis')).toBeVisible();
});
