/**
 * Template de référence (/ry-admin, servi en lecture seule) :
 * - sa page charge Bodoni Moda et Jost chez un service de polices externe. Pendant les tests, cette
 *   demande reçoit les mêmes fichiers woff2 que le back-office (public/fonts) : les deux côtés
 *   s'affichent avec des polices identiques et aucun appel ne sort de la machine ;
 * - ses données de démonstration sont datées de fin novembre 2026 et son « aujourd'hui » vient de
 *   l'horloge du navigateur : la date est figée au TEMPLATE_TODAY, sinon la grille et la semaine
 *   du tableau de bord se vident avec le temps.
 */
import { Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const FONTS_DIR = resolve(__dirname, '../../public/fonts');

/** Feuille du back-office (src/styles/fonts.css), avec les polices servies sous /__fonts/. */
const FONT_CSS = readFileSync(resolve(__dirname, '../../src/styles/fonts.css'), 'utf8').replaceAll(
  "url('/fonts/",
  "url('/__fonts/",
);

/** « Aujourd'hui » du template : un mercredi au milieu de ses données de démonstration. */
export const TEMPLATE_TODAY = new Date('2026-11-25T10:00:00Z');

/** À appeler avant d'ouvrir une page du template : polices locales, date figée. */
export async function prepareTemplate(page: Page): Promise<void> {
  // Date.now() et new Date() figés ; les minuteries (animations) continuent normalement.
  await page.clock.setFixedTime(TEMPLATE_TODAY);
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) =>
    route.request().resourceType() === 'stylesheet'
      ? route.fulfill({ contentType: 'text/css', body: FONT_CSS })
      : route.abort(),
  );
  await page.route(/\/__fonts\/[\w-]+\.woff2$/, (route) =>
    route.fulfill({
      contentType: 'font/woff2',
      path: resolve(FONTS_DIR, new URL(route.request().url()).pathname.split('/').pop()!),
    }),
  );
}
