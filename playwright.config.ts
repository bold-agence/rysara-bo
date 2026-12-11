/**
 * Tests de bout en bout du back-office (Playwright, navigateur réel).
 *
 * - Variables : E2E_BO_URL, E2E_API_URL, E2E_MAILPIT_URL, E2E_TEMPLATE_URL (voir .env.example et
 *   e2e/support/env.ts), lues dans .env ou dans le terminal (qui l'emporte). Aucune par défaut.
 * - globalSetup (e2e/support/test-api.ts) : rysara-api construite, lancée sur la base temporaire
 *   rysara_verif (créée, migrée, seedée), avec ADMIN_URL = E2E_BO_URL ; arrêtée et la base
 *   supprimée à la fin.
 * - Le back-office est la construction de production (dist/, `npm run build` d'abord), servie
 *   avec les en-têtes de sécurité du README (CSP comprise) ; le template est servi en lecture seule.
 * - Un seul processus de test : l'API est partagée et limite les connexions (5 par minute).
 * - Navigateur : le Chrome installé sur la machine (aucun téléchargement), ou PLAYWRIGHT_CHANNEL.
 *
 * Projets :
 * - auth : connexion, session, mots de passe, invitation, pages d'erreur (`npm run e2e`) ;
 * - users : écran Utilisateurs, matrice des permissions avec de vrais comptes (`npm run e2e`) ;
 * - reservations : liste, fiche, e-mails au client et actions sur de vraies réservations
 *   (`npm run e2e`) ;
 * - template-* / bo-* : captures comparées (`npm run visual:reference` puis `npm run visual`) ;
 * - flex : largeurs de 320 à 2560 px, paysage, zoom 200 % (`npm run flex`) ;
 * - perf : fluidité mesurée sur tablette, processeur ralenti 2 fois (`npm run perf`).
 */
// En premier : lecture du .env (une variable du terminal l'emporte).
import { E2E, TEST_SITE_URL } from './e2e/support/env';
import { defineConfig } from '@playwright/test';
import { Source, VIEWPORTS, ViewportName } from './e2e/support/viewports';

const SOURCES: Source[] = ['template', 'bo'];
const VIEWPORT_NAMES = Object.keys(VIEWPORTS) as ViewportName[];
const BASE_URLS: Record<Source, string> = { template: E2E.templateUrl, bo: E2E.boUrl };

export default defineConfig({
  testDir: './e2e',
  // Même nom de fichier pour le template et le back-office : la capture du BO est comparée à
  // celle du template.
  snapshotPathTemplate: '{testDir}/visual/__screenshots__/{arg}{ext}',
  globalSetup: './e2e/support/test-api.ts',
  workers: 1,
  fullyParallel: false,
  timeout: 120_000,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  expect: {
    timeout: 10_000,
    toHaveScreenshot: {
      // Écart toléré : 0,5 % des pixels, avec une petite marge de couleur (lissage des polices).
      maxDiffPixelRatio: 0.005,
      threshold: 0.2,
      animations: 'disabled',
      caret: 'hide',
    },
  },
  use: {
    channel: process.env['PLAYWRIGHT_CHANNEL'] ?? 'chrome',
    locale: 'fr-FR',
    timezoneId: 'Africa/Dakar',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'auth',
      testMatch: 'auth/**/*.spec.ts',
      use: { baseURL: E2E.boUrl, viewport: VIEWPORTS.desktop },
    },
    {
      name: 'users',
      testMatch: 'users/**/*.spec.ts',
      use: { baseURL: E2E.boUrl, viewport: VIEWPORTS.desktop },
    },
    {
      name: 'reservations',
      testMatch: 'reservations/**/*.spec.ts',
      use: { baseURL: E2E.boUrl, viewport: VIEWPORTS.desktop },
    },
    {
      name: 'messages',
      testMatch: 'messages/**/*.spec.ts',
      use: { baseURL: E2E.boUrl, viewport: VIEWPORTS.desktop },
    },
    {
      name: 'availability',
      testMatch: 'availability/**/*.spec.ts',
      use: { baseURL: E2E.boUrl, viewport: VIEWPORTS.desktop },
    },
    {
      name: 'accommodations',
      testMatch: 'accommodations/**/*.spec.ts',
      use: { baseURL: E2E.boUrl, viewport: VIEWPORTS.desktop },
    },
    {
      name: 'extras',
      testMatch: 'extras/**/*.spec.ts',
      use: { baseURL: E2E.boUrl, viewport: VIEWPORTS.desktop },
    },
    {
      name: 'settings',
      testMatch: 'settings/**/*.spec.ts',
      use: { baseURL: E2E.boUrl, viewport: VIEWPORTS.desktop },
    },
    {
      name: 'dashboard',
      testMatch: 'dashboard/**/*.spec.ts',
      use: { baseURL: E2E.boUrl, viewport: VIEWPORTS.desktop },
    },
    ...SOURCES.flatMap((source) =>
      VIEWPORT_NAMES.map((viewport) => ({
        name: `${source}-${viewport}`,
        testMatch: 'visual/**/*.spec.ts',
        metadata: { source, viewport },
        use: {
          baseURL: BASE_URLS[source],
          viewport: VIEWPORTS[viewport],
          reducedMotion: 'reduce' as const,
        },
      })),
    ),
    {
      name: 'flex',
      testMatch: 'flex/**/*.spec.ts',
      use: { baseURL: E2E.boUrl, viewport: VIEWPORTS.desktop, reducedMotion: 'reduce' },
    },
    {
      name: 'perf',
      testMatch: 'perf/**/*.spec.ts',
      // Sans trace : ses captures d'écran en continu retarderaient les images mesurées.
      use: { baseURL: E2E.boUrl, viewport: VIEWPORTS.tablet, trace: 'off' },
    },
  ],
  webServer: [
    {
      command: `node e2e/support/static-server.mjs template "${E2E.templateDir}" ${E2E.templateUrl}`,
      url: `${E2E.templateUrl}/ry-admin/`,
      reuseExistingServer: false,
    },
    {
      command: `node e2e/support/static-server.mjs back-office dist/rysara-bo/browser ${E2E.boUrl}`,
      url: `${E2E.boUrl}/robots.txt`,
      reuseExistingServer: false,
      env: { RY_API_URL: E2E.apiUrl, RY_SITE_URL: TEST_SITE_URL },
    },
  ],
});
