/**
 * Fluidité mesurée (exigence permanente), sur tablette (768 × 1024) : le back-office sert à
 * l'équipe sur ordinateur ou tablette. Processeur ralenti 2 fois, réseau ralenti (150 ms
 * d'aller-retour, 9 Mbit/s) et cache désactivé, comme un enregistrement Performance de Chrome.
 * Fichiers servis compressés, comme en production. Le téléphone n'a pas d'exigence de fluidité :
 * son affichage est vérifié par le balayage des largeurs (`npm run flex`).
 *
 * Vérifié à chaque passage :
 * - chargement : CLS < 0,05 ;
 * - interactions (saisie, œil du mot de passe, envoi, menu, confirmation, défilement, cases à
 *   cocher, passage de la liste à une fiche, fenêtre de confirmation ; mouvements : fondu entre
 *   les écrans, trait des onglets, squelettes, panneau des filtres, fenêtres) : latence de
 *   chaque interaction < 200 ms (équivalent INP), aucune tâche > 100 ms, aucune image de plus de
 *   100 ms et moins de 5 % d'images de plus de 33 ms (60 images par seconde visées).
 *
 * Relevé sans être exigé (affiché et joint au rapport, perf-*.json) : LCP et tâches longues du
 * chargement. Ce ralentissement appliqué varie beaucoup d'une machine (et d'un passage) à l'autre ;
 * l'exigence LCP < 2,5 s est mesurée avec Lighthouse mobile (voir README, « Tests »).
 * L'API est simulée. Lancement : `npm run perf`.
 */
import { CDPSession, Page, expect, test } from '@playwright/test';
import {
  ACCOMMODATIONS_EDITOR,
  mockAccommodations,
  serveSitePhotos,
} from '../support/mock-accommodations';
import { DEMO_USER, mockApi } from '../support/mock-api';
import { DASHBOARD_USER, mockDashboard } from '../support/mock-dashboard';
import { EXTRAS_MANAGER, mockExtras } from '../support/mock-extras';
import { SETTINGS_MANAGER, mockSettings } from '../support/mock-settings';
import { MESSAGES_MANAGER, manyMessages, mockMessages } from '../support/mock-messages';
import {
  AVAILABILITY_EDITOR,
  busyAvailability,
  mockAvailability,
} from '../support/mock-availability';
import { TEAM_SUPERADMIN, largeTeam, mockTeam } from '../support/mock-team';
import {
  RESERVATIONS_MANAGER,
  manyReservations,
  mockReservations,
} from '../support/mock-reservations';

interface Measures {
  lcp: number;
  cls: number;
  loadLongTasks: number[];
  longTasks: number[];
  /** `target` : id ou balise de l'élément visé (pour trouver une interaction lente). */
  interactions: { name: string; duration: number; target: string }[];
  frames: number[];
}

declare global {
  interface Window {
    __ryPerf: Measures & { phase: 'load' | 'interact'; recording: boolean };
  }
}

/** Observateurs installés avant le chargement de la page. */
function installObservers(): void {
  const perf: Window['__ryPerf'] = {
    phase: 'load',
    recording: false,
    lcp: 0,
    cls: 0,
    loadLongTasks: [],
    longTasks: [],
    interactions: [],
    frames: [],
  };
  window.__ryPerf = perf;
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries() as (PerformanceEntry & {
      value: number;
      hadRecentInput: boolean;
    })[]) {
      if (!entry.hadRecentInput) {
        perf.cls += entry.value;
      }
    }
  }).observe({ type: 'layout-shift', buffered: true });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      perf.lcp = entry.startTime;
    }
  }).observe({ type: 'largest-contentful-paint', buffered: true });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      (perf.phase === 'load' ? perf.loadLongTasks : perf.longTasks).push(
        Math.round(entry.duration),
      );
    }
  }).observe({ type: 'longtask', buffered: true });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries() as (PerformanceEntry & {
      interactionId: number;
      target: Element | null;
    })[]) {
      if (entry.interactionId) {
        const target = entry.target;
        perf.interactions.push({
          name: entry.name,
          duration: Math.round(entry.duration),
          target: target ? target.id || target.tagName.toLowerCase() : '?',
        });
      }
    }
  }).observe({ type: 'event', durationThreshold: 16, buffered: true } as PerformanceObserverInit);
  let last = 0;
  const frame = (time: number) => {
    if (perf.recording && last) {
      perf.frames.push(Math.round((time - last) * 10) / 10);
    }
    last = time;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

/** Ralentissement du processeur (règle du back-office : ordinateur ou tablette). */
const CPU_SLOWDOWN = 2;

async function throttle(page: Page): Promise<CDPSession> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_SLOWDOWN });
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 150,
    downloadThroughput: (9 * 1024 * 1024) / 8,
    uploadThroughput: (1.5 * 1024 * 1024) / 8,
  });
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  return cdp;
}

async function startInteractions(page: Page): Promise<void> {
  // Une seconde de calme après le chargement (polices, images), puis les mesures d'interaction.
  await page.waitForTimeout(1000);
  await page.evaluate(() => {
    window.__ryPerf.phase = 'interact';
    window.__ryPerf.recording = true;
  });
}

async function results(page: Page, name: string): Promise<Measures> {
  // Laisse les dernières entrées arriver (event timing est publié après l'image suivante).
  await page.waitForTimeout(500);
  const measures = await page.evaluate((): Measures => {
    const { lcp, cls, loadLongTasks, longTasks, interactions, frames } = window.__ryPerf;
    return { lcp, cls, loadLongTasks, longTasks, interactions, frames };
  });
  const navigationTimings = await page.evaluate(() => {
    const [navigation] = performance.getEntriesByType(
      'navigation',
    ) as PerformanceNavigationTiming[];
    const resources = (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).map(
      (entry) =>
        `${entry.name.split('/').pop()} ${Math.round(entry.startTime)}→${Math.round(entry.responseEnd)}`,
    );
    return { responseEnd: Math.round(navigation?.responseEnd ?? 0), resources };
  });
  const summary = {
    lcpMs: Math.round(measures.lcp),
    cls: Math.round(measures.cls * 1000) / 1000,
    loadLongTasksMs: measures.loadLongTasks,
    interactionLongTasksMs: measures.longTasks,
    worstInteractionMs: Math.max(0, ...measures.interactions.map((entry) => entry.duration)),
    interactions: measures.interactions.length,
    slowestInteractions: [...measures.interactions]
      .sort((a, b) => b.duration - a.duration)
      .slice(0, 5)
      .map((entry) => `${entry.name} ${entry.target} ${entry.duration} ms`),
    navigation: navigationTimings,
    frames: measures.frames.length,
    framesOver33Ms: measures.frames.filter((duration) => duration > 33.4).length,
    worstFrameMs: Math.max(0, ...measures.frames),
  };
  console.log(`${name}: ${JSON.stringify(summary)}`);
  await test.info().attach(`perf-${name}.json`, {
    body: JSON.stringify({ summary, measures }, null, 2),
    contentType: 'application/json',
  });
  return measures;
}

function check(measures: Measures): void {
  expect(measures.cls, 'CLS').toBeLessThan(0.05);
  expect(
    measures.longTasks.filter((duration) => duration > 100),
    'tasks over 100 ms during interactions',
  ).toEqual([]);
  for (const interaction of measures.interactions) {
    expect(interaction.duration, `interaction ${interaction.name} (ms)`).toBeLessThan(200);
  }
  expect(
    measures.frames.filter((duration) => duration > 100),
    'frames longer than 100 ms during interactions',
  ).toEqual([]);
  const late = measures.frames.filter((duration) => duration > 33.4).length;
  expect(late / Math.max(1, measures.frames.length), 'share of frames over 33 ms').toBeLessThan(
    0.05,
  );
}

test('login page: load, typing, password eye, errors', async ({ page }) => {
  await page.addInitScript(installObservers);
  await mockApi(page, null);
  await throttle(page);
  await page.goto('/login', { waitUntil: 'load' });
  await expect(page.getByRole('heading', { name: 'Connexion' })).toBeVisible();
  await startInteractions(page);

  await page.getByLabel('E-mail').click();
  await page.getByLabel('E-mail').pressSequentially('mariama.sarr@example.com', { delay: 40 });
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page.getByRole('alert')).toHaveText('Indiquez votre mot de passe.');
  await page.getByLabel('Mot de passe', { exact: true }).pressSequentially('mot-de-passe', {
    delay: 40,
  });
  await page.getByRole('button', { name: 'Afficher le mot de passe' }).click();
  await page.getByRole('button', { name: 'Masquer le mot de passe' }).click();
  await page.getByLabel('Rester connecté').check();
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page.getByRole('alert')).toHaveText('E-mail ou mot de passe incorrect.');

  check(await results(page, 'login'));
});

test('« Mon compte » in the shell: load, menu, confirmation, form', async ({ page }) => {
  await page.addInitScript(installObservers);
  await mockApi(page, DEMO_USER);
  await throttle(page);
  await page.goto('/account', { waitUntil: 'load' });
  await expect(page.getByRole('heading', { name: 'Mon compte' })).toBeVisible();
  await startInteractions(page);

  await page.getByRole('button', { name: 'Ouvrir le menu' }).click();
  await expect(page.locator('#mobile-menu')).toBeVisible();
  await page.getByRole('button', { name: 'Fermer le menu' }).click();
  await page.getByRole('button', { name: 'Me déconnecter de partout' }).click();
  await page.getByRole('button', { name: 'Annuler', exact: true }).click();
  await page.getByLabel('Mot de passe actuel').pressSequentially('mot-de-passe', { delay: 40 });
  await page.getByRole('button', { name: 'Changer le mot de passe' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.mouse.wheel(0, 600);
  await page.waitForTimeout(300);
  await page.mouse.wheel(0, -600);

  check(await results(page, 'account'));
});

test('forgot password and invitation pages: load', async ({ page }) => {
  await page.addInitScript(installObservers);
  await mockApi(page, null);
  await throttle(page);
  await page.goto('/forgot-password', { waitUntil: 'load' });
  await expect(page.getByRole('heading', { name: 'Mot de passe oublié' })).toBeVisible();
  await startInteractions(page);
  await page.getByLabel('E-mail').pressSequentially('mariama.sarr@example.com', { delay: 40 });
  check(await results(page, 'forgot-password'));
});

test('users: list of 55 people, boxes, user page, confirmation window', async ({ page }) => {
  await page.addInitScript(installObservers);
  await mockApi(page, TEAM_SUPERADMIN);
  await mockTeam(page, largeTeam(TEAM_SUPERADMIN.id, 50));
  await throttle(page);
  await page.goto('/users', { waitUntil: 'load' });
  await expect(page.locator('a.user').first()).toBeVisible();
  await startInteractions(page);

  await page.getByRole('tab', { name: 'Inviter une personne' }).click();
  await page.getByLabel('Prénom').pressSequentially('Mame', { delay: 40 });
  for (const code of ['reservations-view', 'messages-read', 'users-manage']) {
    await page.locator(`#invite-permission-${code}`).check();
  }
  await page.getByRole('button', { name: "Envoyer l'invitation" }).click();
  await expect(page.locator('.invite__error')).toBeVisible();
  await page.getByRole('tab', { name: /^Équipe/ }).click();
  await page.mouse.wheel(0, -2000);
  await page.waitForTimeout(300);
  await page.mouse.wheel(0, 1500);
  await page.waitForTimeout(300);
  await page.locator('a.user', { hasText: 'fatou.ba@example.com' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Fatou Ba' })).toBeVisible();
  await page.locator('#user-permission-dashboard-view').check();
  await page.locator('#user-permission-dashboard-view').uncheck();
  await page.getByRole('button', { name: 'Désactiver le compte' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeHidden();

  check(await results(page, 'users'));
});

test('reservations: list of 300, tabs, search, fiche, e-mail and entry windows', async ({
  page,
}) => {
  await page.addInitScript(installObservers);
  await mockApi(page, RESERVATIONS_MANAGER);
  await mockReservations(page, manyReservations(300));
  await throttle(page);
  await page.goto('/reservations', { waitUntil: 'load' });
  await expect(page.locator('a.booking').first()).toBeVisible();
  await startInteractions(page);

  await page.getByRole('tab', { name: /À traiter/ }).click();
  await expect(page).toHaveURL(/status=PENDING/);
  await page.getByLabel('Rechercher').pressSequentially('Diop', { delay: 40 });
  await expect(page).toHaveURL(/q=Diop/);
  await page.getByLabel('Rechercher').fill('');
  await page.getByRole('button', { name: 'Page 2' }).click();
  await expect(page).toHaveURL(/page=2/);
  await page.mouse.wheel(0, 1500);
  await page.waitForTimeout(300);
  await page.mouse.wheel(0, -1500);
  await page.locator('a.booking').first().click();
  await expect(page.locator('.detail__meta')).toBeVisible();
  await page.getByRole('button', { name: 'Confirmer le séjour' }).click();
  await expect(page.locator('#mail-body')).toBeVisible();
  await page.locator('#mail-body').pressSequentially(' Merci.', { delay: 40 });
  await page.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.getByRole('link', { name: '← Toutes les réservations' }).click();
  await expect(page.locator('a.booking').first()).toBeVisible();
  await page.getByRole('button', { name: /Nouvelle réservation/ }).click();
  const entry = page.getByRole('dialog');
  await entry.getByLabel('Hébergement').selectOption({ label: 'Chambre Jardin' });
  await entry.getByLabel('Nom du client').pressSequentially('Faye', { delay: 40 });
  await expect(entry.getByLabel('Montant (FCFA)')).toHaveValue(/^[\d\s]+$/);
  await page.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeHidden();

  check(await results(page, 'reservations'));
});

test('messages: list of 200, folders, filters, message, reply preview', async ({ page }) => {
  await page.addInitScript(installObservers);
  await mockApi(page, MESSAGES_MANAGER);
  await mockMessages(page, manyMessages(200));
  await throttle(page);
  await page.goto('/messages', { waitUntil: 'load' });
  await expect(page.locator('a.message').first()).toBeVisible();
  await startInteractions(page);

  await page.getByRole('tab', { name: /Archivés/ }).click();
  await expect(page).toHaveURL(/folder=archived/);
  await page.getByRole('tab', { name: /Boîte de réception/ }).click();
  await page.getByRole('button', { name: /^Filtres/ }).click();
  await page.getByLabel('Non lus seulement').check();
  await expect(page).toHaveURL(/unread=1/);
  await page.getByLabel('Sujet').selectOption({ label: 'Un séjour' });
  await page.getByLabel('Rechercher').pressSequentially('Anna', { delay: 40 });
  await expect(page).toHaveURL(/q=Anna/);
  await page.getByRole('button', { name: 'Effacer les filtres' }).click();
  await page.getByRole('button', { name: 'Page 2' }).click();
  await expect(page).toHaveURL(/page=2/);
  await page.mouse.wheel(0, 1500);
  await page.waitForTimeout(300);
  await page.mouse.wheel(0, -1500);
  await page.locator('a.message').first().click();
  await expect(page.locator('#reply-body')).toBeVisible();
  await page.locator('#reply-body').pressSequentially(' Merci.', { delay: 40 });
  await page.getByRole('button', { name: 'Envoyer la réponse' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.getByRole('link', { name: 'Message suivant' }).click();
  await expect(page.locator('#reply-body')).toBeVisible();
  await page.getByRole('link', { name: /← Tous les messages/ }).click();
  await expect(page.locator('a.message').first()).toBeVisible();

  check(await results(page, 'messages'));
});

test('availability: grid of 30 nights, one-click actions, night, month, rooms taken', async ({
  page,
}) => {
  await page.addInitScript(installObservers);
  await mockApi(page, AVAILABILITY_EDITOR);
  await mockReservations(page);
  await mockAvailability(page, busyAvailability());
  await throttle(page);
  await page.goto('/availability', { waitUntil: 'load' });
  await expect(page.locator('.bk-room').first()).toBeVisible();
  await startInteractions(page);

  // Actions en un clic : la case change sans recharger la grille.
  const room = page.locator('.bk-room').first();
  await room.locator('.bk-nb:enabled').nth(5).click();
  await expect(room.locator('.bk-plus').first()).toBeVisible();
  await room.locator('.bk-plus').first().click();
  await room.locator('.bk-st:enabled').nth(6).click();
  await expect(room.locator('.bk-st.is-closed').first()).toBeVisible();
  await room.locator('.bk-st.is-closed').first().click();
  // Défilement horizontal de la grille, puis 30 nuits suivantes et retour.
  await page.locator('section.bk').evaluate((element) => element.scrollBy({ left: 900 }));
  await page.waitForTimeout(300);
  await page.getByRole('button', { name: '30 nuits suivantes' }).click();
  await expect(page).toHaveURL(/from=/);
  await page.getByRole('button', { name: "Aujourd'hui" }).click();
  await expect(page).toHaveURL(/\/availability$/);
  // Détail d'une nuit, « Tout le mois », « Chambres prises par type ».
  await page.locator('.bk-pill').first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /^Voir les \d+ du mois$/ }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Chambres prises par type' }).click();
  const taken = page.getByRole('dialog');
  await taken.getByRole('button', { name: 'Une chambre prise de plus : Chambre Jardin' }).click();
  await taken.getByRole('button', { name: 'Une chambre prise de plus : Chambre Jardin' }).click();
  await taken.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeHidden();

  check(await results(page, 'availability'));
});

test('accommodations: list, order, sheet typing, photos, save', async ({ page }) => {
  await page.addInitScript(installObservers);
  await mockApi(page, ACCOMMODATIONS_EDITOR);
  await mockAccommodations(page);
  await serveSitePhotos(page);
  await throttle(page);
  await page.goto('/accommodations', { waitUntil: 'load' });
  await expect(page.locator('.room__img').first()).toBeVisible();
  await startInteractions(page);

  // Ordre en un clic, puis visibilité (masquer : confirmation ; remettre : immédiat).
  await page.getByRole('button', { name: 'Reculer Chambre Standard dans la liste' }).click();
  await page.getByRole('button', { name: 'Avancer Chambre Standard dans la liste' }).click();
  await page.locator('.room').first().getByRole('checkbox').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Masquer' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.locator('.room').first().getByRole('checkbox').click();
  await page.mouse.wheel(0, 1500);
  await page.waitForTimeout(300);
  await page.mouse.wheel(0, -1500);

  // Fiche : saisie, onglet English, icône, photos, enregistrement.
  await page.locator('.room__edit').first().click();
  await expect(page.locator('.ph img').first()).toBeVisible();
  await page.locator('textarea').first().pressSequentially(' Très calme.', { delay: 40 });
  await page.getByRole('tab', { name: 'English' }).click();
  await page.getByRole('tab', { name: 'Français' }).click();
  await page.locator('button.eq-ico').first().click();
  await page.locator('.eq-choice').nth(1).click();
  await page.getByRole('button', { name: 'Mettre la photo 3 en photo principale' }).click();
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.locator('.save-bar__status')).toHaveText('Aucune modification');
  await page.getByRole('link', { name: '← Tous les hébergements' }).click();
  await expect(page.locator('.room__img').first()).toBeVisible();

  check(await results(page, 'accommodations'));
});

test('extras: order, online box, tabs, dialog typing, save, delete refused', async ({ page }) => {
  await page.addInitScript(installObservers);
  await mockApi(page, EXTRAS_MANAGER);
  await mockExtras(page);
  await throttle(page);
  await page.goto('/extras', { waitUntil: 'load' });
  await expect(page.locator('.extra').first()).toBeVisible();
  await startInteractions(page);

  // Ordre en un clic, visibilité immédiate.
  await page
    .getByRole('button', { name: 'Descendre Transfert aéroport → hôtel dans la liste' })
    .click();
  await page
    .getByRole('button', { name: 'Monter Transfert aéroport → hôtel dans la liste' })
    .click();
  await page.locator('.extra').last().getByRole('checkbox').click();
  await expect(page.locator('.extra').last().getByRole('checkbox')).toBeChecked();

  // Onglets : aperçu puis liste.
  await page.getByRole('tab', { name: 'Aperçu sur le site' }).click();
  await expect(page.locator('.svc').first()).toBeVisible();
  await page.getByRole('tab', { name: 'Services' }).click();
  await expect(page.locator('.extra').first()).toBeVisible();

  // Fenêtre : saisie, « sur demande », enregistrement.
  await page.getByRole('button', { name: 'Modifier Pressing' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('input.in').nth(2).pressSequentially(', sous 24 h', { delay: 40 });
  await dialog.getByText('Sur demande (sans prix affiché)').click();
  await dialog.locator('input.in').nth(4).pressSequentially('8000', { delay: 40 });
  await dialog.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();

  // Suppression refusée (service réservé) → masquer à la place.
  await page.getByRole('button', { name: 'Supprimer Voiture avec chauffeur' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Supprimer' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Masquer à la place' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();

  check(await results(page, 'extras'));
});

test('settings: typing, tabs, variables, live preview, recap and save', async ({ page }) => {
  await page.addInitScript(installObservers);
  await mockApi(page, SETTINGS_MANAGER);
  await mockSettings(page);
  await throttle(page);
  await page.goto('/settings', { waitUntil: 'load' });
  await expect(page.locator('.save-bar')).toBeVisible();
  await startInteractions(page);

  // Coordonnées et horaires.
  await page.locator('input[type="tel"]').nth(1).fill('');
  await page
    .locator('input[type="tel"]')
    .nth(1)
    .pressSequentially('+221 70 000 00 01', { delay: 40 });
  await page.locator('input[type="time"]').first().fill('14:00');

  // E-mail de confirmation : saisie dans une longue lettre, aperçu en direct, variables, langue.
  await page.getByRole('tab', { name: 'E-mail de confirmation' }).click();
  const letter = page.locator('textarea');
  await letter.click();
  await letter.press('Control+End');
  await letter.pressSequentially('\nÀ très bientôt,', { delay: 40 });
  await page.getByRole('button', { name: 'Insérer « Nom du client » dans la lettre' }).click();
  await page.getByRole('tab', { name: 'English' }).click();
  await page.getByRole('tab', { name: 'Français' }).click();
  await page.mouse.wheel(0, 1500);
  await page.waitForTimeout(300);
  await page.mouse.wheel(0, -1500);

  // Récapitulatif, enregistrement.
  await page.locator('.save-bar').getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.locator('.save-bar__status')).toHaveText('Aucune modification');

  check(await results(page, 'settings'));
});

test('dashboard: load, indicators, lists, week grid, return to the tab', async ({ page }) => {
  await page.addInitScript(installObservers);
  await mockApi(page, DASHBOARD_USER);
  const dashboard = await mockDashboard(page);
  await throttle(page);
  await page.goto('/dashboard', { waitUntil: 'load' });
  await expect(page.locator('.cell').first()).toBeVisible();
  await startInteractions(page);

  // Défilement de la page et de la grille de la semaine.
  await page.mouse.wheel(0, 1200);
  await page.waitForTimeout(300);
  await page.locator('.week').evaluate((element) => element.scrollBy({ left: 300 }));
  await page.waitForTimeout(300);
  await page.mouse.wheel(0, -1200);
  // Survol des cases et des lignes.
  await page.locator('.cell').nth(3).hover();
  await page.locator('a.arrival').first().hover();
  // Une fiche, puis retour au tableau de bord (relu).
  await page.locator('a.arrival').first().click();
  await expect(page).toHaveURL(/\/reservations\//);
  await page.goBack();
  await expect(page.locator('.cell').first()).toBeVisible();
  // Retour sur l'onglet : relu sans saut de mise en page.
  const before = dashboard.reads();
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  // Deux minutes plus tard (plus d'une minute depuis la dernière lecture).
  await page.evaluate(() => {
    const now = Date.now.bind(Date);
    Date.now = () => now() + 120_000;
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect.poll(() => dashboard.reads()).toBeGreaterThan(before);
  await expect(page.locator('.cell').first()).toBeVisible();

  check(await results(page, 'dashboard'));
});

test('motion: screens cross-fade, tabs slide, skeletons, filters panel and windows', async ({
  page,
}) => {
  await page.addInitScript(installObservers);
  await mockApi(page, TEAM_SUPERADMIN);
  await mockTeam(page, largeTeam(TEAM_SUPERADMIN.id, 30));
  await mockExtras(page);
  await mockMessages(page, manyMessages(60));
  await mockReservations(page, manyReservations(120));
  await throttle(page);
  await page.goto('/reservations', { waitUntil: 'load' });
  await expect(page.locator('a.booking').first()).toBeVisible();
  await startInteractions(page);

  // Écran à écran par le menu : fondu enchaîné, squelette puis liste. Tablette : menu replié.
  const menu = page.getByRole('navigation', { name: 'Back-office' }).filter({ visible: true });
  const openMenu = page.getByRole('button', { name: 'Ouvrir le menu' });
  for (const [label, row] of [
    ['Messages', 'a.message'],
    ['Services', '.extra'],
    ['Utilisateurs', 'a.user'],
    ['Réservations', 'a.booking'],
  ] as const) {
    if (await openMenu.isVisible()) {
      await openMenu.click();
    }
    await menu.getByRole('link', { name: label }).click();
    await expect(page.locator(row).first()).toBeVisible();
  }

  // Onglets : le trait glisse, la liste apparaît en fondu.
  for (const name of [/À traiter/, /Confirmées/, /Toutes/]) {
    await page.getByRole('tab', { name }).click();
    await expect(page.getByRole('tab', { name })).toHaveAttribute('aria-selected', 'true');
    await page.waitForTimeout(250);
  }

  // Panneau des filtres : ouverture et fermeture en douceur.
  const toggle = page.getByRole('button', { name: /^Filtres/ });
  await toggle.click();
  await expect(page.getByLabel('Provenance')).toBeVisible();
  await page.waitForTimeout(250);
  await toggle.click();
  await expect(page.getByLabel('Provenance')).toBeHidden();

  // Fenêtre : ouverture puis fermeture en fondu.
  await page.getByRole('button', { name: /Nouvelle réservation/ }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.waitForTimeout(250);
  await page.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(page.locator('dialog')).toHaveCount(0);

  check(await results(page, 'motion'));
});
