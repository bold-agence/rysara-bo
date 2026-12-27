/**
 * Écran Hébergements comparé au template (/ry-admin, « Hébergements » puis « Modifier » sur la
 * première carte), en 3 tailles : liste (en-tête, carte, photo, nom, résumé, prix, pied) et fiche
 * (onglets, champs, équipements, tarifs, photos, barre noire).
 *
 * Le contenu diffère volontairement du template (API simulée, flèches d'ordre, textes
 * alternatifs) : on compare la mise en page et les styles mesurés des deux côtés
 * (accommodations-styles-*.json, référence écrite par `npm run visual:reference`).
 *
 * États sans équivalent dans le template (studio et ses forfaits, erreurs, confirmation de
 * masquage, départ d'une fiche modifiée, choix d'une icône, textes alternatifs, lecture seule,
 * erreur de chargement) : photographiés dans e2e/visual/__screenshots__/screens/ pour validation.
 * L'API est simulée ; les photos viennent des images du template.
 */
import { Locator, Page, expect, test } from '@playwright/test';
import { join } from 'node:path';
import { settle } from '../support/layout';
import {
  ACCOMMODATIONS_EDITOR,
  PRICING_ONLY,
  demoAccommodations,
  mockAccommodations,
  serveSitePhotos,
} from '../support/mock-accommodations';
import { API_PATTERN, json, mockApi } from '../support/mock-api';
import { prepareTemplate } from '../support/template';
import { Source, ViewportName } from '../support/viewports';
import { tabUnderline } from '../support/tab-ink';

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
      .getByRole('button', { name: /^Hébergements/ })
      .click();
  } else {
    await mockApi(page, ACCOMMODATIONS_EDITOR);
    await mockAccommodations(page);
    await serveSitePhotos(page);
    await page.goto('/accommodations');
  }
  await expect(page.getByRole('heading', { level: 1, name: 'Hébergements' })).toBeVisible();
  await expect(
    page.locator('section[aria-label="Liste des hébergements"] article').first(),
  ).toBeVisible();
  await settle(page);
}

async function openSheet(page: Page, source: Source) {
  const first = page.locator('section[aria-label="Liste des hébergements"] article').first();
  await first.getByText('Modifier', { exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Chambre Standard/i })).toBeVisible();
  if (source === 'bo') {
    await expect(page.locator('.ph img').first()).toBeVisible();
  }
  await settle(page);
}

function listParts(page: Page, source: Source) {
  const card = page.locator('section[aria-label="Liste des hébergements"] article').first();
  const header = page
    .locator(source === 'template' ? 'main header' : 'ry-page-header header')
    .first();
  const body = source === 'template' ? card.locator('> div').nth(0) : card.locator('.room__body');
  const foot = source === 'template' ? card.locator('> div').nth(1) : card.locator('.room__foot');
  return {
    header,
    label: header.locator('.lbl').first(),
    title: header.locator('h1'),
    intro: source === 'template' ? header.locator('> span') : page.locator('.intro'),
    grid: page.locator('section[aria-label="Liste des hébergements"]'),
    card,
    image: card.locator('img').first(),
    body,
    category: body.locator('.lbl'),
    name: body.locator('.serif'),
    summary: source === 'template' ? body.locator('span').nth(2) : card.locator('.room__summary'),
    price: source === 'template' ? body.locator('span').nth(3) : card.locator('.room__price'),
    foot,
    online: foot.locator('label'),
    edit: foot.getByText('Modifier', { exact: true }),
  };
}

function sheetParts(page: Page, source: Source) {
  const main = page.locator('main');
  const texts = main.locator('section.card').first();
  const rates = main.locator('section.card', {
    has: page.getByRole('heading', { name: 'Tarifs' }),
  });
  const photos = main.locator('section.card', {
    has: page.getByRole('heading', { name: /^Photos/ }),
  });
  return {
    back: main.getByText('← Tous les hébergements'),
    tab: texts.getByRole('tab', { name: 'Français' }),
    tabs: texts.locator('[role="tablist"]'),
    fieldLabel: texts.locator('.field .lbl').first(),
    name: texts.locator('input.serif'),
    intro: texts.locator('textarea').first(),
    equipRow:
      source === 'template' ? texts.locator('li.row').first() : texts.locator('.eq__row').first(),
    equipIcon: texts.locator('.eq-ico').first(),
    rates,
    ratesTitle: rates.locator('h2'),
    rateInput: rates.locator('input').first(),
    photos,
    mainPhoto: photos.locator('figure.ph').first(),
    photo: photos.locator('figure.ph').nth(1),
    number: photos.locator('.ph__n').first(),
    bar: source === 'template' ? main.locator('div.on-dark').last() : page.locator('.save-bar'),
    save: page.getByRole('button', { name: 'Enregistrer' }),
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

test('accommodations: layout and styles of the list and the sheet', async ({ page }) => {
  const { source, viewport } = project();
  await openList(page, source, viewport);
  const list = listParts(page, source);
  const listStyles = {
    header: await measure(list.header, ['x', 'width', 'padding-bottom', 'border-bottom']),
    label: await measure(list.label, [...TEXT, 'letter-spacing', 'text-transform']),
    title: await measure(list.title, [...TEXT, 'text-transform']),
    intro: await measure(list.intro, [...TEXT, 'max-width']),
    grid: await measure(list.grid, [
      'x',
      'width',
      'grid-template-columns',
      'row-gap',
      'column-gap',
    ]),
    card: await measure(list.card, ['width', 'background-color', 'border-top']),
    image: await measure(list.image, ['width', 'height', 'object-fit']),
    body: await measure(list.body, [...PADDING, 'row-gap']),
    category: await measure(list.category, [...TEXT, 'letter-spacing', 'text-transform']),
    name: await measure(list.name, [...TEXT, 'line-height', 'text-transform']),
    summary: await measure(list.summary, TEXT),
    price: await measure(list.price, TEXT),
    foot: await measure(list.foot, [...PADDING, 'border-top', 'margin-top']),
    online: await measure(list.online, ['min-height', ...TEXT]),
    // Trait du lien : hauteur de la boîte et espace sous le texte, comme le template.
    edit: await measure(list.edit, [
      ...TEXT,
      'letter-spacing',
      'text-transform',
      'height',
      'padding-bottom',
      'border-bottom',
    ]),
  };

  await openSheet(page, source);
  const sheet = sheetParts(page, source);
  const sheetStyles = {
    back: await measure(sheet.back, [...TEXT, 'text-transform']),
    tabs: await measure(sheet.tabs, [...PADDING, 'border-bottom', 'column-gap']),
    tab: {
      ...(await measure(sheet.tab, ['min-height', ...TEXT])),
      'border-bottom': await tabUnderline(sheet.tab),
    },
    fieldLabel: await measure(sheet.fieldLabel, [...TEXT, 'letter-spacing', 'text-transform']),
    name: await measure(sheet.name, [...TEXT, 'text-transform', 'border-bottom']),
    intro: await measure(sheet.intro, [...TEXT, 'line-height']),
    equipRow: await measure(sheet.equipRow, ['min-height', 'border-bottom', ...TEXT]),
    equipIcon: await measure(sheet.equipIcon, ['width', 'height']),
    rates: await measure(sheet.rates, [...PADDING, 'row-gap']),
    ratesTitle: await measure(sheet.ratesTitle, [...TEXT]),
    rateInput: await measure(sheet.rateInput, ['height', ...TEXT, 'border-bottom']),
    photos: await measure(sheet.photos, [...PADDING]),
    mainPhoto: await measure(sheet.mainPhoto, ['width', 'height']),
    photo: await measure(sheet.photo, ['width', 'height']),
    number: await measure(sheet.number, [...TEXT, 'background-color']),
    bar: await measure(sheet.bar, [...PADDING, 'background-color', 'position']),
    save: await measure(sheet.save, ['height', 'background-color', ...TEXT]),
  };
  expect(JSON.stringify({ list: listStyles, sheet: sheetStyles }, null, 2)).toMatchSnapshot(
    `accommodations-styles-${viewport}.json`,
  );
});

test('accommodations screens without a template equivalent', async ({ page }) => {
  const { source, viewport } = project();
  test.skip(source === 'template', 'back-office only');
  const folder = join(__dirname, '__screenshots__', 'screens');
  const shoot = async (name: string, target: 'page' | 'dialog' = 'page') => {
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());
    await settle(page);
    const path = join(folder, `${name}-${viewport}.png`);
    await page.screenshot(target === 'dialog' ? { path } : { path, fullPage: true });
  };

  await mockApi(page, ACCOMMODATIONS_EDITOR);
  await mockAccommodations(page, demoAccommodations());
  await serveSitePhotos(page);
  await page.goto('/accommodations');
  await expect(page.locator('.room__img').first()).toBeVisible();
  await shoot('accommodations');

  await page.locator('.room').first().getByRole('checkbox').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await shoot('accommodations-dialog-hide', 'dialog');
  await page.keyboard.press('Escape');

  // Studio : forfaits, séjour minimum, stock fixe.
  await page.goto('/accommodations/6');
  await expect(page.locator('.package__line').first()).toBeVisible();
  await shoot('accommodations-studio');

  // Vérifications avant envoi.
  await page.locator('.package__input').nth(2).fill('900000');
  await page.getByRole('tab', { name: 'English' }).click();
  await page.locator('input.serif').fill(' ');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.locator('.save-bar__status')).toHaveText('Corrigez les champs signalés.');
  await shoot('accommodations-errors');

  // Choix d'une icône, textes alternatifs.
  await page.getByRole('button', { name: 'Annuler' }).click();
  await page.locator('button.eq-ico').first().click();
  await expect(page.locator('.eq-pick')).toBeVisible();
  await page.locator('.alts summary').click();
  await shoot('accommodations-icons-alts');

  // Quitter une fiche modifiée.
  await page.locator('.eq__remove').first().click();
  await page.getByRole('link', { name: '← Tous les hébergements' }).click();
  await expect(page.getByRole('dialog', { name: 'Quitter sans enregistrer ?' })).toBeVisible();
  await shoot('accommodations-dialog-leave', 'dialog');
  await page.keyboard.press('Escape');

  // Lecture seule des textes (prix seulement).
  await page.unrouteAll();
  await mockApi(page, PRICING_ONLY);
  await mockAccommodations(page);
  await serveSitePhotos(page);
  await page.goto('/accommodations/1');
  await expect(page.locator('.ph img').first()).toBeVisible();
  await shoot('accommodations-pricing-only');

  // Erreur de chargement.
  await page.unrouteAll();
  await mockApi(page, ACCOMMODATIONS_EDITOR);
  await page.route(API_PATTERN, (route) =>
    new URL(route.request().url()).pathname.endsWith('/admin/accommodations')
      ? json(route, 500, { statusCode: 500, code: 'INTERNAL_ERROR', message: 'Error' })
      : route.fallback(),
  );
  await page.goto('/accommodations');
  await expect(page.getByRole('button', { name: 'Réessayer' })).toBeVisible();
  await shoot('accommodations-error');
});
