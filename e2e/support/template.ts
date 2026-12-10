/**
 * Template de référence (/ry-admin, servi en lecture seule) : sa page charge Bodoni Moda et Jost
 * chez un service de polices externe. Pendant les tests, cette demande reçoit les mêmes fichiers
 * woff2 que le back-office (public/fonts) : les deux côtés s'affichent avec des polices identiques
 * et aucun appel ne sort de la machine.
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

/** À appeler avant d'ouvrir une page du template. */
export async function useLocalFonts(page: Page): Promise<void> {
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
