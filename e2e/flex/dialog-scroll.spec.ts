/**
 * Fenêtres : la page derrière ne défile plus du tout (ScrollLockService, logique de admin.js du
 * template). Pour chaque fenêtre (nouvelle réservation, confirmation, services, utilisateurs,
 * paramètres), sur ordinateur (molette, clavier) et sur tablette (toucher) :
 * - molette ou doigt sur le voile, puis dans la fenêtre jusqu'au bout et retour : la page ne bouge
 *   pas d'un pixel ;
 * - PageDown, Fin, flèches, Début : idem ; Tab ne sort jamais vers la page ;
 * - rien ne se décale à l'ouverture (largeur et position du titre) ;
 * - à la fermeture, la page est exactement à sa position et le focus revient au bouton.
 * L'API est simulée.
 */
import { Locator, Page, expect, test } from '@playwright/test';
import { mockApi } from '../support/mock-api';
import { EXTRAS_MANAGER, longExtras, mockExtras } from '../support/mock-extras';
import {
  RESERVATIONS_MANAGER,
  manyReservations,
  mockReservations,
} from '../support/mock-reservations';
import { SETTINGS_MANAGER, demoSettings, mockSettings } from '../support/mock-settings';
import { TEAM_SUPERADMIN, largeTeam, mockTeam } from '../support/mock-team';
import { VIEWPORTS } from '../support/viewports';

type Gesture = 'wheel' | 'touch';

/** Doigt qui glisse de (x, y) vers le haut de `dy` pixels (vers le bas si négatif). */
async function swipe(page: Page, x: number, y: number, dy: number): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let step = 1; step <= 8; step++) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x, y: y - (dy * step) / 8 }],
    });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(250);
}

const scrollY = (page: Page) => page.evaluate(() => window.scrollY);

async function checkDialog(page: Page, opener: Locator, gesture: Gesture): Promise<void> {
  const max = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  await page.evaluate((y) => scrollTo(0, y), Math.min(500, Math.max(0, max - 10)));
  await opener.evaluate((element) => element.scrollIntoView({ block: 'nearest' }));
  const layout = () =>
    page.evaluate(() => ({
      width: document.documentElement.clientWidth,
      title: Math.round(document.querySelector('h1')!.getBoundingClientRect().x),
    }));
  const before = await layout();
  // Position au moment du clic (Playwright peut faire défiler la page avant de cliquer).
  await page.evaluate(() => {
    addEventListener('pointerdown', () => document.body.setAttribute('data-y', String(scrollY)), {
      capture: true,
      once: true,
    });
  });
  await opener.click();
  const dialog = page.locator('dialog[open]');
  await expect(dialog).toBeVisible();
  await page.waitForTimeout(250);
  const y0 = Number(await page.locator('body').getAttribute('data-y'));
  expect(await layout()).toEqual(before);

  const box = (await dialog.boundingBox())!;
  const viewport = page.viewportSize()!;
  const veil = { x: 8, y: viewport.height - 60 };
  const inside = { x: box.x + box.width / 2, y: box.y + Math.min(box.height / 2, 200) };
  if (gesture === 'touch') {
    await swipe(page, veil.x, veil.y, 300);
    await swipe(page, veil.x, veil.y - 300, -300);
    for (let i = 0; i < 4; i++) await swipe(page, inside.x, inside.y + 100, 400);
    for (let i = 0; i < 4; i++) await swipe(page, inside.x, inside.y, -400);
  } else {
    await page.mouse.move(veil.x, veil.y);
    await page.mouse.wheel(0, 800);
    await page.mouse.wheel(0, -800);
    await page.mouse.move(inside.x, inside.y);
    for (let i = 0; i < 6; i++) await page.mouse.wheel(0, 600);
    for (let i = 0; i < 6; i++) await page.mouse.wheel(0, -600);
    await page.waitForTimeout(250);
  }
  expect(await scrollY(page)).toBe(y0);

  for (const key of ['PageDown', 'End', 'ArrowDown', 'PageUp', 'Home']) {
    await page.keyboard.press(key);
  }
  expect(await scrollY(page)).toBe(y0);
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press('Tab');
    // La barre du navigateur (focus sur body) est permise ; la page derrière, jamais.
    const behind = await page.evaluate(() => {
      const element = document.activeElement;
      return !!element && element !== document.body && !element.closest('dialog[open]');
    });
    expect(behind).toBe(false);
  }
  expect(await scrollY(page)).toBe(y0);

  await page.keyboard.press('Escape');
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  expect(await scrollY(page)).toBe(y0);
  await expect(opener).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.className)).not.toContain(
    'is-scroll-locked',
  );
}

async function everyDialog(page: Page, gesture: Gesture): Promise<void> {
  await mockApi(page, RESERVATIONS_MANAGER);
  await mockReservations(page, manyReservations(60));
  await page.goto('/reservations');
  await expect(page.locator('a.booking').first()).toBeVisible();
  await checkDialog(page, page.getByRole('button', { name: /Nouvelle réservation/ }), gesture);

  await page.goto('/reservations/RY-1000');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  for (const name of ['Confirmer le séjour', 'Modifier les services', 'Modifier la réservation']) {
    await checkDialog(page, page.getByRole('button', { name, exact: true }), gesture);
  }

  await page.unrouteAll();
  await mockApi(page, EXTRAS_MANAGER);
  await mockExtras(
    page,
    [...longExtras(), ...longExtras()].map((extra, index) => ({
      ...extra,
      id: index + 1,
      code: `${extra.code}_${index}`,
    })),
  );
  await page.goto('/extras');
  await expect(page.getByRole('heading', { level: 1, name: 'Services' })).toBeVisible();
  await checkDialog(page, page.getByRole('button', { name: '+ Ajouter un service' }), gesture);

  await page.unrouteAll();
  await mockApi(page, TEAM_SUPERADMIN);
  await mockTeam(page, largeTeam(TEAM_SUPERADMIN.id, 20));
  await page.goto('/users/4');
  await expect(page.getByRole('heading', { level: 1, name: 'Fatou Ba' })).toBeVisible();
  await checkDialog(page, page.getByRole('button', { name: 'Désactiver le compte' }), gesture);

  await page.unrouteAll();
  await mockApi(page, SETTINGS_MANAGER);
  await mockSettings(page, demoSettings());
  await page.goto('/settings');
  await page.getByLabel('Arrivée à partir de').fill('14:00');
  await checkDialog(
    page,
    page.locator('.save-bar').getByRole('button', { name: 'Enregistrer' }),
    gesture,
  );
}

test('dialogs freeze the page behind: wheel and keyboard (computer)', async ({ page }) => {
  test.setTimeout(180_000);
  await everyDialog(page, 'wheel');
});

test.describe('tablet', () => {
  test.use({ viewport: VIEWPORTS.tablet, hasTouch: true });

  test('dialogs freeze the page behind: touch and keyboard (tablet)', async ({ page }) => {
    test.setTimeout(180_000);
    await everyDialog(page, 'touch');
  });
});
