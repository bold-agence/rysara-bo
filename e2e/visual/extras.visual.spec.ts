/**
 * Écran Services comparé au template (/ry-admin, « Services »), en 3 tailles : en-tête, ligne de
 * la liste (noms, prix, case « En ligne », Modifier / Supprimer) et fenêtre « Ajouter un service ».
 *
 * Écart voulu (validé) : le template montre l'aperçu à côté de la liste, le back-office le met
 * dans un onglet (« Aperçu sur le site », ?vue=apercu) pour que chaque vue ait toute la largeur ;
 * les flèches d'ordre sont un ajout. On compare donc les styles mesurés des deux côtés
 * (extras-styles-*.json, référence écrite par `npm run visual:reference`), pas l'image entière.
 *
 * États sans équivalent dans le template (onglet d'aperçu, aperçu vide, erreurs de la fenêtre,
 * « sur demande », confirmation de suppression, refus EXTRA_IN_USE, liste vide, erreur de
 * chargement) : photographiés dans e2e/visual/__screenshots__/screens/ pour validation.
 * L'API est simulée.
 */
import { Locator, Page, expect, test } from '@playwright/test';
import { join } from 'node:path';
import { settle } from '../support/layout';
import { API_PATTERN, json, mockApi } from '../support/mock-api';
import { EXTRAS_MANAGER, demoExtras, mockExtras } from '../support/mock-extras';
import { prepareTemplate } from '../support/template';
import { Source, ViewportName } from '../support/viewports';

function project(): { source: Source; viewport: ViewportName } {
  return test.info().project.metadata as { source: Source; viewport: ViewportName };
}

const TEMPLATE_SESSION = 'rysara-admin-session';

async function openList(page: Page, source: Source, viewport: ViewportName) {
  if (source === 'template') {
    await prepareTemplate(page);
    await page.addInitScript((key) => sessionStorage.setItem(key, 'reception'), TEMPLATE_SESSION);
    await page.goto('/ry-admin/');
    if (viewport !== 'desktop') {
      await page.locator('div.on-dark button[aria-expanded]').first().click();
    }
    await page
      .getByRole('navigation', { name: 'Back-office' })
      .getByRole('button', { name: /^Services/ })
      .click();
  } else {
    await mockApi(page, EXTRAS_MANAGER);
    await mockExtras(page);
    await page.goto('/extras');
  }
  await expect(page.getByRole('heading', { level: 1, name: 'Services' })).toBeVisible();
  await expect(page.locator('section[aria-label="Services proposés"] .row').first()).toBeVisible();
  await settle(page);
}

function listParts(page: Page, source: Source) {
  const header = page
    .locator(source === 'template' ? 'main header' : 'ry-page-header header')
    .first();
  const card = page.locator('section[aria-label="Services proposés"]');
  const row = card.locator('.row').first();
  const names = source === 'template' ? row.locator('> span').nth(0) : row.locator('.extra__names');
  return {
    header,
    label: header.locator('.lbl').first(),
    title: header.locator('h1'),
    add: header.getByRole('button', { name: '+ Ajouter un service' }),
    card,
    row,
    nameFr: names.locator('span').nth(0),
    nameEn: names.locator('span').nth(1),
    price: source === 'template' ? row.locator('> span').nth(1) : row.locator('.extra__price'),
    online: row.locator('label'),
    edit: row.getByText('Modifier', { exact: true }),
    remove: row.getByText('Supprimer', { exact: true }),
  };
}

function dialogParts(page: Page) {
  const dialog = page.getByRole('dialog');
  return {
    kicker: dialog.locator('.lbl').first(),
    title: dialog.locator('h2'),
    fieldLabel: dialog.locator('.field .lbl').first(),
    input: dialog.locator('.field input').first(),
    select: dialog.locator('.field select'),
    onRequest: dialog.getByText('Sur demande (sans prix affiché)'),
    cancel: dialog.getByRole('button', { name: 'Annuler' }),
    submit: dialog.getByRole('button', { name: 'Ajouter le service' }),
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
const LINK = [
  ...TEXT,
  'letter-spacing',
  'text-transform',
  'height',
  'padding-bottom',
  'border-bottom',
];

test('extras: layout and styles of the list and the dialog', async ({ page }) => {
  const { source, viewport } = project();
  await openList(page, source, viewport);
  const list = listParts(page, source);
  const listStyles = {
    header: await measure(list.header, ['x', 'width', 'padding-bottom', 'border-bottom']),
    label: await measure(list.label, [...TEXT, 'letter-spacing', 'text-transform']),
    title: await measure(list.title, [...TEXT, 'text-transform']),
    add: await measure(list.add, ['height', 'background-color', ...TEXT]),
    // Largeur non comparée : la liste a toute la largeur (aperçu dans un onglet, pas à côté).
    card: await measure(list.card, ['x', 'background-color', 'border-top']),
    row: await measure(list.row, [...PADDING, 'border-bottom', 'column-gap', 'row-gap']),
    nameFr: await measure(list.nameFr, TEXT),
    nameEn: await measure(list.nameEn, TEXT),
    price: await measure(list.price, ['width', 'white-space', ...TEXT]),
    online: await measure(list.online, ['min-height', ...TEXT]),
    edit: await measure(list.edit, LINK),
    remove: await measure(list.remove, LINK),
  };

  await list.add.click();
  const dialog = dialogParts(page);
  await expect(dialog.title).toHaveText('Ajouter un service');
  // Champs mesurés au repos : le back-office place le curseur dans le premier champ (trait de
  // focus), le template non.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());
  await settle(page);
  const dialogStyles = {
    kicker: await measure(dialog.kicker, [...TEXT, 'letter-spacing', 'text-transform']),
    title: await measure(dialog.title, TEXT),
    fieldLabel: await measure(dialog.fieldLabel, [...TEXT, 'letter-spacing', 'text-transform']),
    input: await measure(dialog.input, ['height', ...TEXT, 'border-bottom']),
    select: await measure(dialog.select, ['height', ...TEXT]),
    onRequest: await measure(dialog.onRequest, ['min-height', ...TEXT]),
    cancel: await measure(dialog.cancel, ['height', 'background-color', ...TEXT]),
    submit: await measure(dialog.submit, ['height', 'background-color', ...TEXT]),
  };
  expect(JSON.stringify({ list: listStyles, dialog: dialogStyles }, null, 2)).toMatchSnapshot(
    `extras-styles-${viewport}.json`,
  );
});

test('extras screens without a template equivalent', async ({ page }) => {
  const { source, viewport } = project();
  test.skip(source === 'template', 'back-office only');
  const folder = join(__dirname, '__screenshots__', 'screens');
  const shoot = async (name: string, target: 'page' | 'dialog' = 'page') => {
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());
    await settle(page);
    const path = join(folder, `${name}-${viewport}.png`);
    await page.screenshot(target === 'dialog' ? { path } : { path, fullPage: true });
  };

  await mockApi(page, EXTRAS_MANAGER);
  await mockExtras(page, demoExtras());
  await page.goto('/extras');
  await expect(page.locator('.extra').first()).toBeVisible();
  await shoot('extras');

  // Onglet « Aperçu sur le site », fidèle à l'étape 1 de la réservation (sans total).
  await page.getByRole('tab', { name: 'Aperçu sur le site' }).click();
  await expect(page.locator('.svc').first()).toBeVisible();
  await shoot('extras-preview');

  // Fenêtre : vérifications avant envoi, puis « sur demande ».
  await page.getByRole('tab', { name: 'Services' }).click();
  await page.getByRole('button', { name: '+ Ajouter un service' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Ajouter le service' }).click();
  await expect(page.getByRole('dialog').locator('.form-error').first()).toBeVisible();
  await shoot('extras-dialog-errors', 'dialog');
  await page.getByRole('dialog').getByText('Sur demande (sans prix affiché)').click();
  await shoot('extras-dialog-on-request', 'dialog');
  await page.keyboard.press('Escape');

  // Suppression : confirmation, puis refus d'un service déjà réservé.
  await page.getByRole('button', { name: 'Supprimer Voiture avec chauffeur' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await shoot('extras-dialog-delete', 'dialog');
  await page.getByRole('dialog').getByRole('button', { name: 'Supprimer' }).click();
  await expect(page.getByRole('dialog')).toContainText('Masquer à la place');
  await shoot('extras-dialog-in-use', 'dialog');
  await page.keyboard.press('Escape');

  // Aucun service en ligne : l'aperçu le dit.
  await page.unrouteAll();
  await mockApi(page, EXTRAS_MANAGER);
  await mockExtras(
    page,
    demoExtras().map((item) => ({ ...item, isPublished: false })),
  );
  await page.goto('/extras?vue=apercu');
  await expect(
    page.getByText("Aucun service en ligne : la rubrique n'apparaît pas sur le site."),
  ).toBeVisible();
  await shoot('extras-preview-empty');

  // Liste vide.
  await page.unrouteAll();
  await mockApi(page, EXTRAS_MANAGER);
  await mockExtras(page, []);
  await page.goto('/extras');
  await expect(page.locator('.extras__empty')).toBeVisible();
  await shoot('extras-empty');

  // Erreur de chargement.
  await page.unrouteAll();
  await mockApi(page, EXTRAS_MANAGER);
  await page.route(API_PATTERN, (route) =>
    new URL(route.request().url()).pathname.endsWith('/admin/extras')
      ? json(route, 500, { statusCode: 500, code: 'INTERNAL_ERROR', message: 'Error' })
      : route.fallback(),
  );
  await page.goto('/extras');
  await expect(page.getByRole('button', { name: 'Réessayer' })).toBeVisible();
  await shoot('extras-load-error');
});
