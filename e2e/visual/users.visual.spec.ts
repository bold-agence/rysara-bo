/**
 * Écran Utilisateurs comparé au template (/ry-admin, écran « Utilisateurs »), en 3 tailles.
 *
 * - En-tête (« Accès au back-office » / « Utilisateurs ») : capture comparée pixel à pixel.
 * - Liste et encart « Inviter une personne » : le contenu diffère volontairement du template
 *   (colonne rôle et accès, prénom et nom séparés, cases des permissions, actions déplacées sur la
 *   fiche) ; l'encart est dans l'onglet « Inviter une personne », en pleine largeur (demandé après
 *   les tests manuels), et non à côté de la liste. On compare donc la mise en page de la liste
 *   (position, largeur, marges des lignes, carré de l'initiale) et les styles des deux, mesurés des
 *   deux côtés : polices et couleurs du nom, de l'e-mail et du statut, de l'encart noir, de ses
 *   champs, de son texte d'aide, de son bouton et de son message d'erreur (users-styles-*.json,
 *   référence écrite par `npm run visual:reference`).
 *
 * Écrans sans équivalent dans le template (fiche, fenêtres de confirmation, cases grisées, erreurs)
 * : photographiés dans e2e/visual/__screenshots__/screens/ pour validation. L'API est simulée.
 */
import { Locator, Page, expect, test } from '@playwright/test';
import { join } from 'node:path';
import { mockApi } from '../support/mock-api';
import { TEAM_MANAGER, TEAM_SUPERADMIN, demoTeam, mockTeam } from '../support/mock-team';
import { settle } from '../support/layout';
import { prepareTemplate } from '../support/template';
import { Source, ViewportName } from '../support/viewports';

function project(): { source: Source; viewport: ViewportName } {
  return test.info().project.metadata as { source: Source; viewport: ViewportName };
}

const TEMPLATE_SESSION = 'rysara-admin-session';

async function openUsers(page: Page, source: Source, viewport: ViewportName): Promise<void> {
  if (source === 'template') {
    await prepareTemplate(page);
    await page.addInitScript((key) => sessionStorage.setItem(key, 'reception'), TEMPLATE_SESSION);
    await page.goto('/ry-admin/');
    if (viewport !== 'desktop') {
      await page.locator('div.on-dark button[aria-expanded]').first().click();
    }
    await page
      .getByRole('navigation', { name: 'Back-office' })
      .getByRole('button', { name: 'Utilisateurs' })
      .click();
  } else {
    await mockApi(page, TEAM_SUPERADMIN);
    await mockTeam(page, demoTeam(TEAM_SUPERADMIN.id));
    await page.goto('/users');
  }
  await expect(page.getByRole('heading', { level: 1, name: 'Utilisateurs' })).toBeVisible();
  await settle(page);
}

/** Parties comparées, côté template et côté back-office. */
function parts(page: Page, source: Source) {
  if (source === 'template') {
    const card = page.locator('main section.card').first();
    const panel = page.locator('main section.on-dark');
    const row = card.locator(':scope > div.row').first();
    const who = row.locator(':scope > span').nth(1);
    return {
      header: page.locator('main header').first(),
      card,
      panel,
      title: panel.locator('.h2'),
      row,
      initial: row.locator(':scope > span').first(),
      name: who.locator(':scope > span').first(),
      email: who.locator(':scope > span').last(),
      status: row.locator(':scope > span').nth(2),
      label: panel.locator('.lbl').first(),
      input: panel.locator('.in').first(),
      help: panel.locator(':scope > p').first(),
      button: panel.locator('.btn'),
      error: panel.getByRole('alert'),
    };
  }
  const panel = page.locator('section.invite');
  const row = page.locator('a.user').first();
  return {
    header: page.locator('ry-page-header header'),
    card: page.locator('section.team'),
    panel,
    title: panel.locator('.h2'),
    row,
    initial: row.locator('.user__initial'),
    name: row.locator('.user__name'),
    email: row.locator('.user__email'),
    status: row.locator('.user__status'),
    label: panel.locator('.field .lbl').first(),
    input: panel.locator('.in').first(),
    help: panel.locator('.aside-panel__text'),
    button: panel.locator('.invite__submit'),
    error: panel.locator('.invite__error'),
  };
}

const BOX = ['x', 'y', 'width', 'height'];

/** Styles calculés et boîte (arrondie au pixel) d'un élément. */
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

test('users screen: header, layout and styles', async ({ page }) => {
  const { source, viewport } = project();
  await openUsers(page, source, viewport);
  const part = parts(page, source);
  await expect(part.header).toHaveScreenshot(`users-header-${viewport}.png`);

  const rowBox = await measure(part.row, ['x', 'y']);
  const initialBox = await measure(part.initial, ['x']);
  const team = {
    // Ni largeur ni hauteur de départ : l'équipe a toute la largeur, sous la barre d'onglets.
    card: await measure(part.card, ['x', 'background-color', 'border-top']),
    row: await measure(part.row, [...PADDING, 'border-bottom', 'column-gap', 'row-gap']),
    initial: {
      ...(await measure(part.initial, ['width', 'height', 'background-color', ...TEXT])),
      offsetX: (initialBox['x'] as number) - (rowBox['x'] as number),
    },
    name: await measure(part.name, TEXT),
    email: await measure(part.email, TEXT),
    status: await measure(part.status, ['width', ...TEXT]),
  };
  // Back-office : l'encart est dans l'onglet « Inviter une personne » (pleine largeur) ; seuls
  // ses styles sont comparés.
  if (source === 'bo') {
    await page.getByRole('tab', { name: 'Inviter une personne' }).click();
    await expect(part.panel).toBeVisible();
  }
  const styles = {
    ...team,
    panel: await measure(part.panel, ['background-color', 'color', ...PADDING, 'row-gap']),
    panelTitle: await measure(part.title, [...TEXT, 'text-transform']),
    fieldLabel: await measure(part.label, [...TEXT, 'letter-spacing', 'text-transform']),
    input: await measure(part.input, ['height', 'border-bottom', 'font-size', 'color']),
    help: await measure(part.help, [...TEXT, 'line-height']),
    button: await measure(part.button, [
      'min-height',
      'background-color',
      'color',
      'font-size',
      'letter-spacing',
    ]),
  };
  await part.button.click();
  await expect(part.error).toBeVisible();
  const error = await measure(part.error, ['color']);
  expect(JSON.stringify({ ...styles, error }, null, 2)).toMatchSnapshot(
    `users-styles-${viewport}.json`,
  );
});

test('users screens without a template equivalent', async ({ page }) => {
  const { source, viewport } = project();
  test.skip(source === 'template', 'back-office only');
  const folder = join(__dirname, '__screenshots__', 'screens');
  const shoot = async (name: string, target: 'page' | 'dialog' = 'page') => {
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());
    await settle(page);
    const path = join(folder, `${name}-${viewport}.png`);
    if (target === 'dialog') {
      await page.screenshot({ path });
    } else {
      await page.screenshot({ path, fullPage: true });
    }
  };
  const team = demoTeam(TEAM_SUPERADMIN.id);

  await mockApi(page, TEAM_SUPERADMIN);
  await mockTeam(page, team);
  await page.goto('/users');
  await expect(page.locator('a.user').first()).toBeVisible();
  await shoot('users');
  await page.getByRole('tab', { name: 'Inviter une personne' }).click();
  await expect(page).toHaveURL(/vue=inviter/);
  await shoot('users-invite');
  await page.getByRole('button', { name: "Envoyer l'invitation" }).click();
  await expect(page.locator('.invite__error')).toBeVisible();
  await shoot('users-errors');

  await page.goto('/users/4');
  await expect(page.getByRole('heading', { level: 1, name: 'Fatou Ba' })).toBeVisible();
  await shoot('user-detail');
  await page.getByRole('button', { name: 'Désactiver le compte' }).click();
  await shoot('user-dialog-disable', 'dialog');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Transférer le rôle de superadmin' }).click();
  await shoot('user-dialog-transfer', 'dialog');
  await page.keyboard.press('Escape');

  await page.goto('/users/6');
  await expect(page.getByRole('heading', { level: 1, name: 'Khady Faye' })).toBeVisible();
  await shoot('user-detail-invited');
  await page.getByRole('button', { name: 'Supprimer le compte' }).click();
  await shoot('user-dialog-delete', 'dialog');
  await page.keyboard.press('Escape');

  await page.goto('/users/5');
  await expect(page.getByRole('heading', { level: 1, name: 'Ousmane Diop' })).toBeVisible();
  await shoot('user-detail-disabled');
  await page.goto('/users/999');
  await expect(page.getByRole('heading', { name: 'Utilisateur introuvable' })).toBeVisible();
  await shoot('user-not-found');

  // Gestionnaire aux droits limités : cases grisées, fiches en lecture seule.
  await page.unrouteAll();
  const managerTeam = demoTeam(TEAM_MANAGER.id);
  await mockApi(page, TEAM_MANAGER);
  await mockTeam(page, managerTeam);
  await page.goto('/users?vue=inviter');
  await expect(page.locator('section.invite')).toBeVisible();
  await shoot('users-limited');
  await page.goto('/users/4');
  await expect(page.getByRole('heading', { level: 1, name: 'Fatou Ba' })).toBeVisible();
  await shoot('user-detail-limited');
  await page.goto('/users/1');
  await expect(page.getByRole('heading', { level: 1, name: 'Mariama Sarr' })).toBeVisible();
  await shoot('user-detail-read-only');

  // Catalogue des permissions injoignable : erreur à la place des cases.
  await page.unrouteAll();
  await mockApi(page, TEAM_SUPERADMIN);
  await mockTeam(page, team, { catalogError: true });
  await page.goto('/users?vue=inviter');
  await expect(page.locator('.invite__catalog-error')).toBeVisible();
  await shoot('users-catalog-error');
});
