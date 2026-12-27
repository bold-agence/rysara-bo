/**
 * Écran Paramètres : le template n'en a pas (ni écran ni entrée de menu). Il est fait avec les
 * pièces du template déjà comparées ailleurs (en-tête, onglets, champs, cartes, barre noire de la
 * fiche hébergement, fenêtres) ; ses états sont photographiés dans
 * e2e/visual/__screenshots__/screens/ pour validation, en 3 tailles. L'API est simulée.
 */
import { Page, expect, test } from '@playwright/test';
import { join } from 'node:path';
import { settle } from '../support/layout';
import { API_PATTERN, json, mockApi } from '../support/mock-api';
import { SETTINGS_MANAGER, demoSettings, mockSettings } from '../support/mock-settings';
import { Source, ViewportName } from '../support/viewports';

function project(): { source: Source; viewport: ViewportName } {
  return test.info().project.metadata as { source: Source; viewport: ViewportName };
}

function field(page: Page, label: string) {
  return page
    .locator('.field', { has: page.locator('.lbl', { hasText: new RegExp(`^${label}$`) }) })
    .locator('input, textarea');
}

test('settings screens (no template equivalent)', async ({ page }) => {
  const { source, viewport } = project();
  test.skip(source === 'template', 'back-office only');
  const folder = join(__dirname, '__screenshots__', 'screens');
  const shoot = async (name: string, target: 'page' | 'dialog' = 'page') => {
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());
    await settle(page);
    const path = join(folder, `${name}-${viewport}.png`);
    await page.screenshot(target === 'dialog' ? { path } : { path, fullPage: true });
  };

  await mockApi(page, SETTINGS_MANAGER);
  await mockSettings(page, demoSettings());
  await page.goto('/settings');
  await expect(field(page, "Nom de l'hôtel")).toBeVisible();
  await shoot('settings-hotel');

  // Vérifications avant envoi.
  await field(page, 'Téléphone').fill('abc');
  await field(page, "E-mail de l'hôtel").fill('pas-une-adresse');
  await page.locator('.save-bar').getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.locator('.save-bar__status')).toHaveText('Corrigez les champs signalés.');
  await shoot('settings-hotel-errors');
  await page.locator('.save-bar').getByRole('button', { name: 'Annuler' }).click();

  // Récapitulatif avec la nouvelle adresse à retaper.
  await field(page, 'Arrivée à partir de').fill('14:00');
  await field(page, "E-mail de l'hôtel").fill('accueil@example.com');
  await page.locator('.save-bar').getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByLabel('Retapez la nouvelle adresse').fill('acceuil@example.com');
  await shoot('settings-dialog-review', 'dialog');
  await page.keyboard.press('Escape');
  await page.locator('.save-bar').getByRole('button', { name: 'Annuler' }).click();

  // E-mail de confirmation : éditeur, variables, aperçu en clair.
  await page.getByRole('tab', { name: 'E-mail de confirmation' }).click();
  await expect(page.locator('.mail__text')).toBeVisible();
  await shoot('settings-email');

  // Erreur de variable dans la lettre anglaise.
  await page.getByRole('tab', { name: 'English' }).click();
  await field(page, 'Lettre \\(anglais\\)').fill('Dear {prenom},\n\n{summary');
  await page.locator('.save-bar').getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.locator('.field .form-error')).toBeVisible();
  await shoot('settings-email-errors');

  // Quitter avec des modifications non enregistrées.
  // Téléphone et tablette : « Mon compte » est dans le menu replié.
  if (viewport !== 'desktop') {
    await page.getByRole('button', { name: 'Ouvrir le menu' }).click();
  }
  await page.getByRole('link', { name: 'Mon compte' }).first().click();
  await expect(page.getByRole('dialog', { name: 'Quitter sans enregistrer ?' })).toBeVisible();
  await shoot('settings-dialog-leave', 'dialog');
  await page.keyboard.press('Escape');

  // Erreur de chargement.
  await page.unrouteAll();
  await mockApi(page, SETTINGS_MANAGER);
  await page.route(API_PATTERN, (route) =>
    new URL(route.request().url()).pathname.endsWith('/admin/settings')
      ? json(route, 500, { statusCode: 500, code: 'INTERNAL_ERROR', message: 'Error' })
      : route.fallback(),
  );
  await page.goto('/settings');
  await expect(page.getByRole('button', { name: 'Réessayer' })).toBeVisible();
  await shoot('settings-load-error');
});
