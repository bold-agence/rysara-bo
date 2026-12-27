/**
 * Écran Réservations comparé au template (/ry-admin, écran « Réservations »), en 3 tailles.
 *
 * Le contenu diffère volontairement du template (filtres hébergement et dates, données de l'API,
 * pas de photo dans les cartes étroites) : on compare donc la mise en page et les styles mesurés
 * des deux côtés (reservations-styles-*.json, référence écrite par `npm run visual:reference`) :
 * en-tête, onglets, carte de la liste ; sur ordinateur, colonnes et marges des lignes, polices de
 * la référence, du client, de la provenance, du montant et des pastilles de statut.
 *
 * Écrans sans équivalent exact (fiche, fenêtres, saisie, lecture seule, erreurs) : photographiés
 * dans e2e/visual/__screenshots__/screens/ pour validation. L'API est simulée.
 */
import { Locator, Page, expect, test } from '@playwright/test';
import { join } from 'node:path';
import { settle } from '../support/layout';
import { mockApi } from '../support/mock-api';
import {
  RESERVATIONS_MANAGER,
  RESERVATIONS_READER,
  mockReservations,
} from '../support/mock-reservations';
import { prepareTemplate } from '../support/template';
import { Source, ViewportName } from '../support/viewports';
import { tabUnderline } from '../support/tab-ink';

function project(): { source: Source; viewport: ViewportName } {
  return test.info().project.metadata as { source: Source; viewport: ViewportName };
}

const TEMPLATE_SESSION = 'rysara-admin-session';

async function openReservations(page: Page, source: Source, viewport: ViewportName) {
  if (source === 'template') {
    await prepareTemplate(page);
    await page.addInitScript((key) => sessionStorage.setItem(key, 'reception'), TEMPLATE_SESSION);
    await page.goto('/ry-admin/');
    if (viewport !== 'desktop') {
      await page.locator('div.on-dark button[aria-expanded]').first().click();
    }
    await page
      .getByRole('navigation', { name: 'Back-office' })
      .getByRole('button', { name: /^Réservations/ })
      .click();
  } else {
    await mockApi(page, RESERVATIONS_MANAGER);
    await mockReservations(page);
    await page.goto('/reservations');
  }
  await expect(page.getByRole('heading', { level: 1, name: 'Réservations' })).toBeVisible();
  await settle(page);
}

function parts(page: Page, source: Source) {
  if (source === 'template') {
    const card = page.locator('section[aria-label="Liste des demandes"]');
    const row = card.locator('button.row').first();
    const badge = (label: string) =>
      card.locator('button.row > span:last-child > span', { hasText: label }).first();
    return {
      header: page.locator('main header').first(),
      label: page.locator('main header .lbl').first(),
      title: page.locator('main header h1'),
      tab: page.getByRole('tab', { selected: true }),
      otherTab: page.getByRole('tab', { selected: false }).first(),
      card,
      head: card.locator(':scope > div.lbl'),
      row,
      reference: row.locator(':scope > span').nth(0),
      client: row.locator(':scope > span').nth(1).locator(':scope > span').first(),
      source: row.locator(':scope > span').nth(2),
      amount: row.locator(':scope > span').nth(5),
      pending: badge('Nouvelle'),
      confirmed: badge('Confirmée'),
    };
  }
  const card = page.locator('section.bookings');
  const row = card.locator('a.booking').first();
  return {
    header: page.locator('ry-page-header header'),
    label: page.locator('ry-page-header header .lbl').first(),
    title: page.locator('ry-page-header h1'),
    tab: page.getByRole('tab', { selected: true }),
    otherTab: page.getByRole('tab', { selected: false }).first(),
    card,
    head: card.locator('.booking--head'),
    row,
    reference: row.locator('.booking__ref'),
    client: row.locator('.booking__name'),
    source: row.locator('.booking__source'),
    amount: row.locator('.booking__amount'),
    pending: card.locator('.badge--pending').first(),
    confirmed: card.locator('.badge--confirmed').first(),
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
const BADGE = [
  'height',
  ...PADDING,
  'font-size',
  'font-weight',
  'letter-spacing',
  'text-transform',
  'color',
  'background-color',
  'border-top',
];

test('reservations screen: layout and styles', async ({ page }) => {
  const { source, viewport } = project();
  await openReservations(page, source, viewport);
  const part = parts(page, source);
  const styles: Record<string, unknown> = {
    header: await measure(part.header, ['x', 'width', 'padding-bottom', 'border-bottom']),
    label: await measure(part.label, [...TEXT, 'letter-spacing', 'text-transform']),
    title: await measure(part.title, [...TEXT, 'text-transform']),
    tab: {
      ...(await measure(part.tab, [...TEXT, 'letter-spacing', 'text-transform'])),
      'border-bottom': await tabUnderline(part.tab),
    },
    otherTab: await measure(part.otherTab, [...TEXT, 'border-bottom']),
    card: await measure(part.card, ['x', 'width', 'background-color', 'border-top']),
  };
  if (viewport === 'desktop') {
    const rowBox = await measure(part.row, ['x']);
    const offset = async (locator: Locator) =>
      ((await measure(locator, ['x']))['x'] as number) - (rowBox['x'] as number);
    Object.assign(styles, {
      head: await measure(part.head, [...PADDING, 'border-bottom', 'column-gap', ...TEXT]),
      row: await measure(part.row, [...PADDING, 'border-bottom', 'column-gap']),
      columns: {
        client: await offset(part.client),
        source: await offset(part.source),
        amount: await offset(part.amount),
      },
      reference: await measure(part.reference, TEXT),
      client: await measure(part.client, TEXT),
      source: await measure(part.source, [...TEXT, 'letter-spacing', 'text-transform']),
      amount: await measure(part.amount, [...TEXT, 'text-align']),
      pending: await measure(part.pending, BADGE),
      confirmed: await measure(part.confirmed, BADGE),
    });
  }
  expect(JSON.stringify(styles, null, 2)).toMatchSnapshot(`reservations-styles-${viewport}.json`);
});

test('reservations screens without a template equivalent', async ({ page }) => {
  const { source, viewport } = project();
  test.skip(source === 'template', 'back-office only');
  const folder = join(__dirname, '__screenshots__', 'screens');
  const shoot = async (name: string, target: 'page' | 'dialog' = 'page') => {
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());
    await settle(page);
    const path = join(folder, `${name}-${viewport}.png`);
    await page.screenshot(target === 'dialog' ? { path } : { path, fullPage: true });
  };

  await mockApi(page, RESERVATIONS_MANAGER);
  await mockReservations(page);
  await page.goto('/reservations');
  await expect(page.locator('a.booking').first()).toBeVisible();
  await shoot('reservations');
  await page.goto('/reservations?status=PENDING&q=zzz');
  await expect(page.getByText('Aucune réservation ne correspond à ces filtres.')).toBeVisible();
  await shoot('reservations-empty');

  await page.goto('/reservations/RY-1000');
  await expect(page.getByRole('heading', { level: 1, name: 'Aminata Diop' })).toBeVisible();
  await shoot('reservation-site-new');
  await page.getByRole('button', { name: 'Confirmer le séjour' }).click();
  await expect(page.locator('#mail-body')).toBeVisible();
  await shoot('reservation-dialog-confirm', 'dialog');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Refuser', exact: true }).click();
  await expect(page.locator('#mail-body')).toBeVisible();
  await shoot('reservation-dialog-decline', 'dialog');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Modifier les services' }).click();
  await expect(page.locator('#extra-BREAKFAST')).toBeVisible();
  await shoot('reservation-dialog-extras', 'dialog');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Modifier la réservation' }).click();
  // Montant calculé de la réservation, affiché dans le champ.
  await expect(page.locator('#form-amount')).toHaveValue(/^[\d\s]+$/);
  await shoot('reservation-dialog-edit', 'dialog');
  await page.keyboard.press('Escape');

  await page.goto('/reservations/RY-1003');
  await expect(page.getByRole('heading', { level: 1, name: 'Claire Dubois' })).toBeVisible();
  await shoot('reservation-confirmed');
  await page.getByRole('button', { name: 'Annuler le séjour' }).click();
  // Aperçu de l'e-mail d'annulation chargé avant la capture.
  await expect(page.getByRole('dialog').locator('.mail__to')).toBeVisible();
  await shoot('reservation-dialog-cancel', 'dialog');
  await page.keyboard.press('Escape');

  // Demande expirée : aucune action, le texte de suivi et « Écrire au client » ; onglet « Expirées ».
  await page.goto('/reservations/RY-1008');
  await expect(page.locator('.decision')).toContainText('Demande expirée');
  await shoot('reservation-expired');
  await page.goto('/reservations?status=EXPIRED');
  await expect(page.locator('a.booking')).toHaveCount(1);
  await shoot('reservations-expired');

  await page.goto('/reservations');
  await page.getByRole('button', { name: /Nouvelle réservation/ }).click();
  await expect(page.locator('#form-accommodationId')).toBeVisible();
  await expect(page.locator('#form-amount')).toHaveAttribute('placeholder', "Calculé par l'API");
  await shoot('reservation-dialog-new', 'dialog');
  await page.keyboard.press('Escape');

  await page.goto('/reservations/RY-9999');
  await expect(page.getByRole('heading', { name: 'Réservation introuvable' })).toBeVisible();
  await shoot('reservation-not-found');

  await page.unrouteAll();
  await mockApi(page, RESERVATIONS_READER);
  await mockReservations(page);
  await page.goto('/reservations/RY-1001');
  await expect(page.getByText('Lecture seule')).toBeVisible();
  await shoot('reservation-read-only');
});
