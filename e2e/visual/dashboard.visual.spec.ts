/**
 * Tableau de bord comparé au template (/ry-admin, écran d'accueil « Tableau de bord »), en 3
 * tailles : en-tête, indicateurs, « À traiter », arrivées, messages et grille de la semaine.
 *
 * Le contenu diffère volontairement du template (données de l'API, arrivées du jour en tête,
 * liens au lieu de boutons) : on compare la mise en page et les styles mesurés des deux côtés
 * (dashboard-styles-*.json, référence écrite par `npm run visual:reference`).
 *
 * États sans équivalent (blocs masqués faute de droit, listes vides, erreur, actualisation en
 * échec) : photographiés dans e2e/visual/__screenshots__/screens/ pour validation. L'API est
 * simulée.
 */
import { Locator, Page, expect, test } from '@playwright/test';
import { join } from 'node:path';
import { settle } from '../support/layout';
import { API_PATTERN, json, mockApi } from '../support/mock-api';
import {
  DASHBOARD_READER,
  DASHBOARD_USER,
  demoDashboard,
  mockDashboard,
} from '../support/mock-dashboard';
import { prepareTemplate } from '../support/template';
import { Source, ViewportName } from '../support/viewports';

function project(): { source: Source; viewport: ViewportName } {
  return test.info().project.metadata as { source: Source; viewport: ViewportName };
}

const TEMPLATE_SESSION = 'rysara-admin-session';

async function openDashboard(page: Page, source: Source) {
  if (source === 'template') {
    await prepareTemplate(page);
    await page.addInitScript((key) => sessionStorage.setItem(key, 'reception'), TEMPLATE_SESSION);
    await page.goto('/ry-admin/');
  } else {
    await mockApi(page, DASHBOARD_USER);
    await mockDashboard(page);
    await page.goto('/dashboard');
  }
  await expect(page.getByRole('heading', { level: 1, name: 'Bonjour' })).toBeVisible();
  await settle(page);
}

function card(page: Page, title: string | RegExp) {
  return page.locator('section.card', { has: page.locator('h2', { hasText: title }) });
}

function parts(page: Page, source: Source) {
  const todo = card(page, 'À traiter');
  const arrivals = card(page, 'Arrivées de la semaine');
  const messages = card(page, /^Messages$/);
  const week = card(page, /^Cette semaine/);
  if (source === 'template') {
    const kpi = page.locator('section[aria-label="En bref"] button.row').first();
    const todoRow = todo.locator('div.row').first();
    const arrival = arrivals.locator('button.row').first();
    return {
      header: page.locator('main header').first(),
      label: page.locator('main header .lbl').first(),
      title: page.locator('main header h1'),
      primary: page.getByRole('button', { name: '+ Nouvelle réservation' }),
      secondary: page.getByRole('button', { name: 'Voir les réservations' }),
      kpis: page.locator('section[aria-label="En bref"]'),
      kpi,
      kpiLabel: kpi.locator('.lbl'),
      kpiValue: kpi.locator('.serif'),
      kpiNote: kpi.locator(':scope > span').last(),
      todo,
      todoHead: todo.locator(':scope > div').first(),
      todoTitle: todo.locator('h2'),
      todoLink: todo.locator('.lnk'),
      todoRow,
      todoImage: todoRow.locator('img'),
      todoAmount: todoRow.locator(':scope > div').nth(1).locator('span').first(),
      todoOpen: todoRow.getByRole('button', { name: 'Ouvrir' }),
      arrivals,
      arrival,
      arrivalDate: arrival.locator(':scope > span').first(),
      arrivalDay: arrival.locator('.serif'),
      messages,
      message: messages.locator('button.row').first(),
      week,
      weekHead: week.locator('.lbl').first(),
      weekName: week.locator('.cal-name').nth(1),
      cell: week.locator('.cell').first(),
    };
  }
  const kpi = page.locator('.kpis .kpi').first();
  const todoRow = todo.locator('.todo').first();
  // Arrivée d'un autre jour : celle du jour est en noir (ajout du back-office, absent du template).
  const arrival = arrivals.locator('a.arrival:not(.is-today)').first();
  return {
    header: page.locator('ry-page-header header'),
    label: page.locator('ry-page-header header .lbl').first(),
    title: page.locator('ry-page-header h1'),
    primary: page.getByRole('button', { name: '+ Nouvelle réservation' }),
    secondary: page.getByRole('link', { name: 'Voir les réservations' }),
    kpis: page.locator('.kpis'),
    kpi,
    kpiLabel: kpi.locator('.lbl'),
    kpiValue: kpi.locator('.kpi__value'),
    kpiNote: kpi.locator('.kpi__note'),
    todo,
    todoHead: todo.locator('.card__head'),
    todoTitle: todo.locator('h2'),
    todoLink: todo.locator('.card__head .lnk'),
    todoRow,
    todoImage: todoRow.locator('.todo__img'),
    todoAmount: todoRow.locator('.todo__amount'),
    todoOpen: todoRow.getByRole('link', { name: /^Ouvrir/ }),
    arrivals,
    arrival,
    arrivalDate: arrival.locator('.arrival__date'),
    arrivalDay: arrival.locator('.arrival__day'),
    messages,
    message: messages.locator('a.message').first(),
    week,
    weekHead: week.locator('.week__line--head .lbl').first(),
    weekName: week.locator('.week__line:not(.week__line--head) .cal-name').first(),
    cell: week.locator('.cell').first(),
  };
}

const BOX = ['x', 'y', 'width', 'height'];

function measure(locator: Locator, properties: string[]): Promise<Record<string, string | number>> {
  return locator.evaluate(
    (element, { properties, box }) => {
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return Object.fromEntries(
        properties.map((name) => [
          name,
          box.includes(name)
            ? Math.round(rect[name as 'x' | 'y' | 'width' | 'height'])
            : style.getPropertyValue(name),
        ]),
      );
    },
    { properties, box: BOX },
  );
}

const TEXT = ['font-family', 'font-size', 'font-weight', 'color'];
const PADDING = ['padding-top', 'padding-right', 'padding-bottom', 'padding-left'];

test('dashboard: layout and styles', async ({ page }) => {
  const { source, viewport } = project();
  await openDashboard(page, source);
  const part = parts(page, source);
  const styles = {
    header: await measure(part.header, ['x', 'width', 'padding-bottom', 'border-bottom']),
    label: await measure(part.label, [...TEXT, 'letter-spacing', 'text-transform']),
    title: await measure(part.title, [...TEXT, 'text-transform']),
    primary: await measure(part.primary, ['height', ...TEXT, 'background-color']),
    secondary: await measure(part.secondary, ['height', ...TEXT, 'border-top']),
    kpis: await measure(part.kpis, [
      'x',
      'width',
      'grid-template-columns',
      'row-gap',
      'background-color',
    ]),
    kpi: await measure(part.kpi, [...PADDING, 'row-gap', 'background-color']),
    kpiLabel: await measure(part.kpiLabel, [...TEXT, 'letter-spacing', 'text-transform']),
    kpiValue: await measure(part.kpiValue, [...TEXT, 'line-height']),
    kpiNote: await measure(part.kpiNote, [...TEXT, 'line-height']),
    todo: await measure(part.todo, ['x', 'width', 'background-color', 'border-top']),
    todoHead: await measure(part.todoHead, [...PADDING, 'border-bottom']),
    todoTitle: await measure(part.todoTitle, [...TEXT, 'text-transform']),
    todoLink: await measure(part.todoLink, [...TEXT, 'letter-spacing', 'border-bottom']),
    todoRow: await measure(part.todoRow, [...PADDING, 'border-bottom', 'column-gap']),
    todoImage: await measure(part.todoImage, ['width', 'height']),
    todoAmount: await measure(part.todoAmount, TEXT),
    todoOpen: await measure(part.todoOpen, ['height', ...TEXT]),
    arrivals: await measure(part.arrivals, ['x', 'width']),
    arrival: await measure(part.arrival, [...PADDING, 'border-bottom', 'column-gap']),
    arrivalDate: await measure(part.arrivalDate, ['width', 'border-top', ...PADDING]),
    arrivalDay: await measure(part.arrivalDay, [...TEXT, 'line-height']),
    messages: await measure(part.messages, ['x', 'width']),
    message: await measure(part.message, [...PADDING, 'border-bottom', 'row-gap']),
    week: await measure(part.week, ['x', 'width']),
    weekHead: await measure(part.weekHead, [...TEXT, 'letter-spacing', 'text-transform']),
    weekName: await measure(part.weekName, ['width', 'position', 'background-color']),
    cell: await measure(part.cell, ['height']),
  };
  expect(JSON.stringify(styles, null, 2)).toMatchSnapshot(`dashboard-styles-${viewport}.json`);
});

test('dashboard states without a template equivalent', async ({ page }) => {
  const { source, viewport } = project();
  test.skip(source === 'template', 'back-office only');
  const folder = join(__dirname, '__screenshots__', 'screens');
  const shoot = async (name: string) => {
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());
    await settle(page);
    await page.screenshot({ path: join(folder, `${name}-${viewport}.png`), fullPage: true });
  };

  await mockApi(page, DASHBOARD_USER);
  await mockDashboard(page);
  await page.goto('/dashboard');
  await expect(page.locator('a.arrival').first()).toBeVisible();
  await shoot('dashboard');

  // Listes vides : textes du template.
  await page.unrouteAll();
  await mockApi(page, DASHBOARD_USER);
  const empty = demoDashboard();
  await mockDashboard(page, {
    ...empty,
    counts: { ...empty.counts, pendingReservations: 0, arrivals: 0, unreadMessages: 0 },
    toProcess: { total: 0, items: [] },
    arrivals: [],
    unreadMessages: { total: 0, items: [] },
  });
  await page.goto('/dashboard');
  await expect(page.getByText('Aucune arrivée prévue cette semaine.')).toBeVisible();
  await shoot('dashboard-empty');

  // Réservations en lecture seule : ni messages, ni grille, ni « Confirmer ».
  await page.unrouteAll();
  await mockApi(page, DASHBOARD_READER);
  await mockDashboard(page, demoDashboard(), DASHBOARD_READER);
  await page.goto('/dashboard');
  await expect(page.locator('a.arrival').first()).toBeVisible();
  await shoot('dashboard-reservations-only');

  // dashboard.view seul : aucun bloc.
  const alone = { ...DASHBOARD_READER, permissions: ['dashboard.view'] };
  await page.unrouteAll();
  await mockApi(page, alone);
  await mockDashboard(page, demoDashboard(), alone);
  await page.goto('/dashboard');
  await expect(page.getByText(/Aucun bloc du tableau de bord/)).toBeVisible();
  await shoot('dashboard-no-block');

  // Première lecture en échec.
  await page.unrouteAll();
  await mockApi(page, DASHBOARD_USER);
  await page.route(API_PATTERN, (route) =>
    new URL(route.request().url()).pathname.endsWith('/admin/dashboard')
      ? json(route, 500, { statusCode: 500, code: 'INTERNAL_ERROR', message: 'Internal error' })
      : route.fallback(),
  );
  await page.goto('/dashboard');
  await expect(page.getByRole('button', { name: 'Réessayer' })).toBeVisible();
  await shoot('dashboard-error');
});
