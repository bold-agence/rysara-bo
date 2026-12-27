/**
 * Écran Disponibilités comparé au template (/ry-admin, écran « Disponibilités »), en 3 tailles :
 * en-tête et bandeau des 30 nuits, grille (jours, hébergement, statut, chiffre à vendre, pastille,
 * prix), « Ce mois-ci » et « Ajouter au calendrier ».
 *
 * Le contenu diffère volontairement du template (données de l'API simulée, studios sans ligne de
 * prix) : on compare la mise en page et les styles mesurés des deux côtés
 * (availability-styles-*.json, référence écrite par `npm run visual:reference`).
 *
 * Fenêtres et états sans équivalent exact (détail d'une nuit, « Tout le mois », « Chambres prises
 * par type », modifier et lever une indisponibilité, lecture seule, erreur) : photographiés dans
 * e2e/visual/__screenshots__/screens/ pour validation. L'API est simulée.
 */
import { Locator, Page, expect, test } from '@playwright/test';
import { join } from 'node:path';
import { settle } from '../support/layout';
import { json, mockApi, API_PATTERN } from '../support/mock-api';
import {
  AVAILABILITY_EDITOR,
  AVAILABILITY_READER,
  busyAvailability,
  demoAvailability,
  mockAvailability,
} from '../support/mock-availability';
import { mockReservations } from '../support/mock-reservations';
import { prepareTemplate } from '../support/template';
import { Source, ViewportName } from '../support/viewports';

function project(): { source: Source; viewport: ViewportName } {
  return test.info().project.metadata as { source: Source; viewport: ViewportName };
}

const TEMPLATE_SESSION = 'rysara-admin-session';

async function openAvailability(page: Page, source: Source, viewport: ViewportName) {
  if (source === 'template') {
    await prepareTemplate(page);
    await page.addInitScript((key) => sessionStorage.setItem(key, 'reception'), TEMPLATE_SESSION);
    await page.goto('/ry-admin/');
    if (viewport !== 'desktop') {
      await page.locator('div.on-dark button[aria-expanded]').first().click();
    }
    await page
      .getByRole('navigation', { name: 'Back-office' })
      .getByRole('button', { name: /^Disponibilités/ })
      .click();
  } else {
    await mockApi(page, AVAILABILITY_EDITOR);
    await mockReservations(page);
    await mockAvailability(page, demoAvailability());
    await page.goto('/availability');
    await expect(page.locator('.bk-room').first()).toBeVisible();
  }
  await expect(page.getByRole('heading', { level: 1, name: 'Disponibilités' })).toBeVisible();
  await settle(page);
}

function parts(page: Page, source: Source) {
  const grid = page.locator('section[aria-label="Disponibilités par hébergement"]');
  const room = grid.locator('.bk-room').first();
  const common = {
    range: page.locator('.bk-range'),
    arrow: page.getByRole('button', { name: '30 nuits suivantes' }),
    help: page.locator('.bk-help'),
    grid,
    day: grid.locator('.bk-days .bk-d').nth(2),
    dayNumber: grid.locator('.bk-days .bk-d').nth(2).locator('b'),
    today: grid.locator('.bk-days .bk-d.is-today b'),
    roomName: room.locator('.bk-tt__name'),
    roomSub: room.locator('.bk-tt__name small'),
    multi: room.locator('.bk-tt .lnk'),
    rowLabel: room.locator('.bk-lab').first(),
    status: room.locator('.bk-st.is-start').first(),
    number: room.locator('.bk-nb').nth(2),
    // Pastille d'une réservation confirmée des deux côtés (la première peut être en attente).
    pill: grid.locator('.bk-pill:not(.is-wait):not(.is-block)').first(),
    price: room.locator('.bk-price').first(),
  };
  if (source === 'template') {
    const month = page.locator('main section.card').filter({ hasText: 'Ce mois-ci' });
    const add = page.locator('main section.on-dark').filter({ hasText: 'Ajouter au calendrier' });
    return {
      ...common,
      header: page.locator('main header').first(),
      label: page.locator('main header .lbl').first(),
      title: page.locator('main header h1'),
      month,
      monthHead: month.locator(':scope > div').first(),
      monthTitle: month.locator('h2'),
      monthRow: month.locator('button.row').first(),
      add,
      addTitle: add.locator('h2'),
      addButton: add.getByRole('button', { name: '+ Nouvelle réservation' }),
    };
  }
  const month = page.locator('section.month');
  const add = page.locator('section.add');
  return {
    ...common,
    header: page.locator('ry-page-header header'),
    label: page.locator('ry-page-header header .lbl').first(),
    title: page.locator('ry-page-header h1'),
    month,
    monthHead: month.locator('.month__head'),
    monthTitle: month.locator('h2'),
    monthRow: month.locator('.item').first(),
    add,
    addTitle: add.locator('h2'),
    addButton: add.getByRole('button', { name: '+ Nouvelle réservation' }),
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

test('availability: layout and styles', async ({ page }) => {
  const { source, viewport } = project();
  await openAvailability(page, source, viewport);
  const part = parts(page, source);
  const styles = {
    header: await measure(part.header, ['x', 'width', 'padding-bottom', 'border-bottom']),
    label: await measure(part.label, [...TEXT, 'letter-spacing', 'text-transform']),
    title: await measure(part.title, [...TEXT, 'text-transform']),
    range: await measure(part.range, [...TEXT, 'min-width', 'text-align']),
    // Position comprise : flèches dans le coin de l'en-tête, comme le template.
    arrow: await measure(part.arrow, ['x', 'width', 'height', 'border-top']),
    help: await measure(part.help, [...TEXT, 'line-height', 'max-width']),
    grid: await measure(part.grid, ['x', 'width', 'background-color', 'overflow-x']),
    day: await measure(part.day, ['width', 'height', ...TEXT]),
    dayNumber: await measure(part.dayNumber, [...TEXT, 'margin-top']),
    today: await measure(part.today, ['width', 'height', 'background-color', 'color']),
    roomName: await measure(part.roomName, [...TEXT, 'text-transform']),
    roomSub: await measure(part.roomSub, TEXT),
    multi: await measure(part.multi, [...TEXT, 'letter-spacing', 'text-transform']),
    rowLabel: await measure(part.rowLabel, ['width', 'position', ...PADDING, ...TEXT]),
    status: await measure(part.status, [
      'height',
      'background-color',
      'color',
      'font-size',
      'border-top-left-radius',
    ]),
    number: await measure(part.number, ['width', 'min-height', ...TEXT]),
    pill: await measure(part.pill, ['height', 'min-width', 'border-top-left-radius', ...TEXT]),
    price: await measure(part.price, TEXT),
    month: await measure(part.month, ['background-color', 'border-top']),
    monthHead: await measure(part.monthHead, [...PADDING, 'border-bottom']),
    monthTitle: await measure(part.monthTitle, [...TEXT, 'text-transform']),
    monthRow: await measure(part.monthRow, [...PADDING, 'border-bottom']),
    add: await measure(part.add, [...PADDING, 'background-color', 'row-gap']),
    addTitle: await measure(part.addTitle, [...TEXT, 'text-transform']),
    addButton: await measure(part.addButton, ['height', 'background-color', ...TEXT]),
  };
  expect(JSON.stringify(styles, null, 2)).toMatchSnapshot(`availability-styles-${viewport}.json`);
});

test('availability screens without a template equivalent', async ({ page }) => {
  const { source, viewport } = project();
  test.skip(source === 'template', 'back-office only');
  const folder = join(__dirname, '__screenshots__', 'screens');
  const shoot = async (name: string, target: 'page' | 'dialog' = 'page') => {
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());
    await settle(page);
    const path = join(folder, `${name}-${viewport}.png`);
    await page.screenshot(target === 'dialog' ? { path } : { path, fullPage: true });
  };

  await mockApi(page, AVAILABILITY_EDITOR);
  await mockReservations(page);
  await mockAvailability(page, busyAvailability());
  await page.goto('/availability');
  await expect(page.locator('.bk-room').first()).toBeVisible();
  await shoot('availability');

  await page.locator('.bk-pill').first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await shoot('availability-dialog-night', 'dialog');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: /^Voir les \d+ du mois$/ }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await shoot('availability-dialog-month', 'dialog');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Chambres prises par type' }).click();
  const taken = page.getByRole('dialog');
  await taken.getByRole('button', { name: 'Une chambre prise de plus : Chambre Jardin' }).click();
  await shoot('availability-dialog-taken', 'dialog');
  await page.keyboard.press('Escape');

  await page
    .locator('section.month')
    .getByRole('button', { name: /Travaux/ })
    .click();
  await expect(page.getByRole('dialog', { name: "Modifier l'indisponibilité" })).toBeVisible();
  await shoot('availability-dialog-edit-block', 'dialog');
  await page.getByRole('button', { name: "Lever l'indisponibilité" }).click();
  await expect(page.getByRole('dialog', { name: "Lever l'indisponibilité" })).toBeVisible();
  await shoot('availability-dialog-lift', 'dialog');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');

  // « Rendre indisponible » : le formulaire d'indisponibilité seul, sans onglets.
  await page.getByRole('button', { name: 'Rendre indisponible', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Rendre indisponible' })).toBeVisible();
  await shoot('availability-dialog-block', 'dialog');
  await page.keyboard.press('Escape');

  await page.unrouteAll();
  await mockApi(page, AVAILABILITY_READER);
  await mockAvailability(page, demoAvailability(), AVAILABILITY_READER);
  await page.goto('/availability');
  await expect(page.getByText('Consultation seulement')).toBeVisible();
  await shoot('availability-read-only');

  await page.unrouteAll();
  await mockApi(page, AVAILABILITY_EDITOR);
  await page.route(API_PATTERN, (route) =>
    new URL(route.request().url()).pathname.endsWith('/admin/availability')
      ? json(route, 500, { statusCode: 500, code: 'INTERNAL_ERROR', message: 'Error' })
      : route.fallback(),
  );
  await page.goto('/availability');
  await expect(page.getByRole('button', { name: 'Réessayer' })).toBeVisible();
  await shoot('availability-error');
});
