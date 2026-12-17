/**
 * Flexibilité : le back-office s'adapte à toutes les largeurs d'écran (exigence permanente).
 *
 * - Balayage de 320 à 1920 px tous les 40 px, plus 2560 px, sur chaque page et chaque état utile
 *   (erreurs affichées, menu du téléphone ouvert, confirmation ouverte) : aucun élément ni texte ne
 *   sort de l'écran, aucune barre de défilement horizontale.
 * - Saisies et noms longs (adresse sans espace à couper).
 * - Téléphones et tablettes en paysage ; zoom 200 % (fenêtre de 1280 px vue comme 640 px, densité
 *   de pixels 2).
 *
 * L'API est simulée (e2e/support/mock-api.ts). Lancement : `npm run flex`.
 */
import { Locator, Page, expect, test } from '@playwright/test';
import { LANDSCAPES, WIDTHS, overflowingElements, settle, sweep } from '../support/layout';
import { MockUser, mockApi } from '../support/mock-api';
import { ALL_PERMISSIONS, demoTeam, mockTeam, summary } from '../support/mock-team';
import {
  longAccommodations,
  mockAccommodations,
  serveSitePhotos,
} from '../support/mock-accommodations';
import { busyAvailability, mockAvailability } from '../support/mock-availability';
import { longMessages, mockMessages } from '../support/mock-messages';
import { longExtras, mockExtras } from '../support/mock-extras';
import { longSettings, mockSettings } from '../support/mock-settings';
import { longDashboard, mockDashboard } from '../support/mock-dashboard';
import { demoReservations, mockReservations } from '../support/mock-reservations';

/** Personne aux noms très longs (inventée). */
const LONG_USER: MockUser = {
  firstName: 'Marie-Charlotte-Évangéline',
  lastName: 'de La Tour-Ndiaye-Diallo-Sarr',
  email: 'marie-charlotte.evangeline.de-la-tour-ndiaye@sous-domaine.example.com',
  isSuperadmin: false,
  permissions: [
    'dashboard.view',
    'reservations.view',
    'reservations.manage',
    'availability.view',
    'availability.edit',
    'accommodations.content',
    'accommodations.pricing',
    'accommodations.visibility',
    'extras.manage',
    'messages.read',
    'messages.reply',
    'settings.manage',
  ],
};

const LONG_EMAIL = LONG_USER.email;

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path, { waitUntil: 'load' });
  await settle(page);
}

test('public pages, from 320 to 2560 px', async ({ page }) => {
  await mockApi(page, null);
  await page.route(/\/auth\/invitation\?/, (route) =>
    route.fulfill({
      contentType: 'application/json',
      headers: {
        'access-control-allow-origin': new URL(page.url()).origin,
        'access-control-allow-credentials': 'true',
      },
      body: JSON.stringify({
        firstName: LONG_USER.firstName,
        lastName: LONG_USER.lastName,
        email: LONG_EMAIL,
      }),
    }),
  );
  const problems: string[] = [];

  await open(page, '/login?reason=expired');
  problems.push(...(await sweep(page, 'connexion (session expirée)')));
  await page.getByLabel('E-mail').fill(LONG_EMAIL);
  await page.getByLabel('Mot de passe', { exact: true }).fill('x'.repeat(60));
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  problems.push(...(await sweep(page, 'connexion (erreur)')));

  await open(page, '/forgot-password');
  await page.getByLabel('E-mail').fill(LONG_EMAIL);
  problems.push(...(await sweep(page, 'mot de passe oublié')));

  await open(page, '/reset-password?token=jeton-de-demonstration');
  await page.getByLabel('Nouveau mot de passe').fill('court');
  await page.getByLabel('Confirmation').fill('court');
  await page.getByRole('button', { name: 'Enregistrer le mot de passe' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  problems.push(...(await sweep(page, 'réinitialisation (erreur)')));

  await open(page, '/reset-password');
  problems.push(...(await sweep(page, 'lien expiré')));

  await page.goto('about:blank');
  await open(page, '/accept-invitation?token=jeton-de-demonstration');
  await expect(page.getByRole('heading', { name: /^Bienvenue/ })).toBeVisible();
  problems.push(...(await sweep(page, 'invitation')));

  await open(page, '/accept-invitation?token=%3C%3E');
  problems.push(...(await sweep(page, 'invitation expirée')));

  expect(problems, problems.join('\n')).toEqual([]);
});

test('shell pages, from 320 to 2560 px', async ({ page }) => {
  await mockApi(page, LONG_USER);
  const problems: string[] = [];

  await open(page, '/account');
  await expect(page.getByRole('heading', { name: 'Mon compte' })).toBeVisible();
  await page.getByLabel('Mot de passe actuel').fill('x'.repeat(40));
  await page.getByRole('button', { name: 'Changer le mot de passe' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  problems.push(...(await sweep(page, 'mon compte (erreur)')));
  await page.getByRole('button', { name: 'Me déconnecter de partout' }).click();
  problems.push(...(await sweep(page, 'mon compte (confirmation)')));

  for (const path of ['/forbidden', '/page-inconnue']) {
    await open(page, path);
    problems.push(...(await sweep(page, path)));
  }

  // Menu du téléphone ouvert, aux largeurs où il existe (moins de 900 px).
  await page.setViewportSize({ width: 375, height: 812 });
  await open(page, '/account');
  await page.getByRole('button', { name: 'Ouvrir le menu' }).click();
  for (let width = 320; width < 900; width += 40) {
    await page.setViewportSize({ width, height: 812 });
    await settle(page);
    for (const element of await overflowingElements(page)) {
      problems.push(`menu ouvert, ${width} px : ${element}`);
    }
  }
  expect(problems, problems.join('\n')).toEqual([]);
});

/** Équipe aux noms et adresses très longs (inventés), vue par un superadmin aux noms longs. */
function longTeam() {
  const actor = { ...LONG_USER, id: 1, isSuperadmin: true, permissions: ALL_PERMISSIONS };
  const long = summary(
    {
      id: 4,
      firstName: 'Anne-Sophie-Ndèye-Coumba',
      lastName: 'Diop-Sall-Mbaye-Thiam-Kane',
      email: 'anne-sophie.ndeye-coumba.diop-sall-mbaye@tres-long-sous-domaine.example.com',
      permissions: ALL_PERMISSIONS.filter((code) => code !== 'users.manage'),
    },
    {
      phone: '+221 00 000 00 00 00 00 00',
      status: 'INVITED',
      invitationExpiresAt: '2099-01-12T10:00:00.000Z',
    },
  );
  return { actor, team: [summary(actor, { canManage: false }), long, ...demoTeam(1).slice(1)] };
}

test('users screens, from 320 to 2560 px', async ({ page }) => {
  const { actor, team } = longTeam();
  await mockApi(page, actor);
  await mockTeam(page, team);
  const problems: string[] = [];

  await open(page, '/users');
  await expect(page.locator('a.user').first()).toBeVisible();
  problems.push(...(await sweep(page, 'utilisateurs')));
  await open(page, '/users?vue=inviter');
  await page.getByLabel('Prénom').fill('Marie-Charlotte-Évangéline-Anne-Sophie');
  await page.getByLabel('E-mail').fill(LONG_EMAIL);
  await page.getByLabel('Téléphone (facultatif)').fill('pas un numéro');
  await page.getByRole('button', { name: "Envoyer l'invitation" }).click();
  await expect(page.locator('.invite__error')).toBeVisible();
  problems.push(...(await sweep(page, 'utilisateurs (erreurs)')));

  for (const [path, heading] of [
    ['/users/4', 'Anne-Sophie'],
    ['/users/1', 'Marie-Charlotte'],
    ['/users/5', 'Ousmane'],
    ['/users/999', 'Utilisateur introuvable'],
  ] as const) {
    await open(page, path);
    await expect(page.getByRole('heading', { level: 1, name: new RegExp(heading) })).toBeVisible();
    problems.push(...(await sweep(page, path)));
  }

  for (const [path, button] of [
    ['/users/4', 'Supprimer le compte'],
    ['/users/5', 'Réactiver le compte'],
    ['/users/2', 'Transférer le rôle de superadmin'],
  ] as const) {
    await open(page, path);
    await page.getByRole('button', { name: button }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    problems.push(...(await sweep(page, `${path} (fenêtre « ${button} »)`)));
  }
  expect(problems, problems.join('\n')).toEqual([]);
});

/** Réservations aux noms, adresses et provenances très longs (inventés). */
function longReservations() {
  const [first, ...rest] = demoReservations();
  return [
    {
      ...first!,
      guest: {
        ...first!.guest,
        firstName: 'Anne-Sophie-Ndèye-Coumba',
        lastName: 'Diop-Sall-Mbaye-Thiam-Kane',
        email: 'anne-sophie.ndeye-coumba.diop-sall-mbaye@tres-long-sous-domaine.example.com',
        phone: '+221 00 000 00 00 00 00 00',
      },
      accommodation: {
        ...first!.accommodation,
        nameFr: 'Suite Terrasse Panoramique Océan Atlantique',
      },
      amount: 12_345_000,
      message: 'x'.repeat(300),
    },
    ...rest,
  ];
}

test('reservations screens, from 320 to 2560 px', async ({ page }) => {
  await mockApi(page, LONG_USER);
  await mockReservations(page, longReservations());
  const problems: string[] = [];

  await open(page, '/reservations?status=PENDING');
  await expect(page.locator('a.booking').first()).toBeVisible();
  await page.getByLabel('Rechercher').fill(LONG_EMAIL);
  await page.getByRole('button', { name: /^Filtres/ }).click();
  await page.getByLabel('Séjours du').fill('2026-12-20');
  await page.getByLabel('Au', { exact: true }).fill('2026-12-01');
  await expect(page.locator('#filter-period-error')).toBeVisible();
  problems.push(...(await sweep(page, 'réservations (filtres, erreur)')));
  await open(page, '/reservations');
  await expect(page.locator('a.booking').first()).toBeVisible();
  problems.push(...(await sweep(page, 'réservations')));

  for (const path of [
    '/reservations/RY-1000',
    '/reservations/RY-1003',
    '/reservations/RY-1008',
    '/reservations/RY-9999',
  ]) {
    await open(page, path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    problems.push(...(await sweep(page, path)));
  }

  for (const [path, button] of [
    ['/reservations/RY-1000', 'Confirmer le séjour'],
    ['/reservations/RY-1000', 'Refuser'],
    ['/reservations/RY-1000', 'Modifier les services'],
    ['/reservations/RY-1000', 'Modifier la réservation'],
    ['/reservations/RY-1003', 'Annuler le séjour'],
    ['/reservations', '+ Nouvelle réservation'],
  ] as const) {
    await open(page, path);
    await page.getByRole('button', { name: button, exact: true }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.waitForTimeout(300);
    problems.push(...(await sweep(page, `${path} (fenêtre « ${button} »)`)));
  }
  expect(problems, problems.join('\n')).toEqual([]);
});

test('reservation photo: thumbnail on narrow cards, beside the stay, nothing without one', async ({
  page,
}) => {
  const [first, second, ...rest] = demoReservations();
  await mockApi(page, LONG_USER);
  await mockReservations(page, [
    first!,
    { ...second!, accommodation: { ...second!.accommodation, photo: null } },
    ...rest,
  ]);
  const size = (locator: Locator) =>
    locator.evaluate((element) => {
      const box = element.getBoundingClientRect();
      return { width: Math.round(box.width), height: Math.round(box.height) };
    });

  // Liste large : pas de vignette (colonnes du tableau) ; cartes étroites : 72 × 72 à gauche.
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, '/reservations');
  const rows = page.locator('a.booking');
  await expect(rows.first()).toBeVisible();
  await expect(rows.first().locator('img.booking__img')).toBeHidden();
  await page.setViewportSize({ width: 375, height: 800 });
  await settle(page);
  const thumbnail = rows.first().locator('img.booking__img');
  await expect(thumbnail).toBeVisible();
  await expect(thumbnail).toHaveAttribute('alt', 'Suite Terrasse, photo principale');
  expect(await size(thumbnail)).toEqual({ width: 72, height: 72 });
  await expect(rows.nth(1).locator('img')).toHaveCount(0);

  // Fiche : 220 px en 4/3 à côté du séjour, jamais étirée à la hauteur des informations ;
  // pleine largeur en 16/9 quand la carte du séjour est étroite (comme le template).
  await page.setViewportSize({ width: 1920, height: 800 });
  await open(page, `/reservations/${first!.reference}`);
  const photo = page.locator('.stay img.stay__img');
  await expect(photo).toBeVisible();
  expect(await size(photo)).toEqual({ width: 220, height: 165 });
  await page.setViewportSize({ width: 375, height: 800 });
  await settle(page);
  const narrow = await size(photo);
  const stay = await size(page.locator('.stay .detail__stay'));
  expect(narrow.width).toBe(stay.width);
  expect(Math.abs(narrow.height - (narrow.width * 9) / 16)).toBeLessThanOrEqual(1);
  await open(page, `/reservations/${second!.reference}`);
  await expect(page.locator('.stay .detail__stay')).toBeVisible();
  await expect(page.locator('.stay img')).toHaveCount(0);
});

test('messages screens, from 320 to 2560 px', async ({ page }) => {
  await mockApi(page, LONG_USER);
  await mockMessages(page, longMessages());
  const problems: string[] = [];

  await open(page, '/messages?unread=1&subject=EVENT');
  await page.getByLabel('Rechercher').fill(LONG_EMAIL);
  await expect(page.locator('.chips__results')).toBeVisible();
  problems.push(...(await sweep(page, 'messages (filtres)')));
  await open(page, '/messages');
  await expect(page.locator('a.message').first()).toBeVisible();
  problems.push(...(await sweep(page, 'messages')));

  for (const path of ['/messages/7', '/messages/4', '/messages/999']) {
    await open(page, path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    problems.push(...(await sweep(page, path)));
  }

  // Historique : lignes repliées (noms et textes très longs), puis tout déplié.
  await open(page, '/messages/7');
  await expect(page.locator('button.reply__toggle')).toHaveCount(2);
  problems.push(...(await sweep(page, 'historique replié')));
  await page.getByRole('button', { name: 'Tout déplier' }).click();
  await expect(page.locator('.reply__content')).toHaveCount(3);
  problems.push(...(await sweep(page, 'historique déplié')));

  await open(page, '/messages/7');
  await page.locator('#reply-body').fill('');
  await page.getByRole('button', { name: 'Envoyer la réponse' }).click();
  await expect(page.locator('#reply-body-error')).toBeVisible();
  problems.push(...(await sweep(page, 'réponse refusée')));
  await page.locator('#reply-body').fill(`Bonjour,\n${'w'.repeat(500)}`);
  await page.getByRole('button', { name: 'Envoyer la réponse' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.waitForTimeout(300);
  problems.push(...(await sweep(page, 'aperçu de la réponse')));

  await open(page, '/messages/1');
  await page.getByRole('button', { name: 'Supprimer' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.waitForTimeout(300);
  problems.push(...(await sweep(page, 'suppression')));
  expect(problems, problems.join('\n')).toEqual([]);
});

test('availability screens, from 320 to 2560 px', async ({ page }) => {
  await mockApi(page, LONG_USER);
  await mockReservations(page);
  await mockAvailability(page, busyAvailability(), LONG_USER);
  const problems: string[] = [];

  // La grille défile dans sa carte : seule la page ne doit jamais déborder.
  await open(page, '/availability');
  await expect(page.locator('.bk-room').first()).toBeVisible();
  problems.push(...(await sweep(page, 'disponibilités')));

  await page.locator('.bk-pill').first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.waitForTimeout(300);
  problems.push(...(await sweep(page, 'détail d’une nuit')));
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: /^Voir les \d+ du mois$/ }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.waitForTimeout(300);
  problems.push(...(await sweep(page, 'tout le mois')));
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Chambres prises par type' }).click();
  await expect(page.getByRole('dialog').locator('.av-row').first()).toBeVisible();
  await page.waitForTimeout(300);
  problems.push(...(await sweep(page, 'chambres prises par type')));
  await page.keyboard.press('Escape');

  await page
    .locator('section.month')
    .getByRole('button', { name: /Travaux/ })
    .click();
  await expect(page.getByRole('dialog', { name: "Modifier l'indisponibilité" })).toBeVisible();
  await page.waitForTimeout(300);
  problems.push(...(await sweep(page, 'modifier une indisponibilité')));
  await page.keyboard.press('Escape');

  // « Rendre indisponible » : le formulaire d'indisponibilité seul.
  await page.getByRole('button', { name: 'Rendre indisponible', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Rendre indisponible' })).toBeVisible();
  await page.waitForTimeout(300);
  problems.push(...(await sweep(page, 'indisponibilité')));
  expect(problems, problems.join('\n')).toEqual([]);
});

test('landscape phones and tablets, menu open', async ({ page }) => {
  const { actor, team } = longTeam();
  await mockApi(page, actor);
  await mockTeam(page, team);
  const problems: string[] = [];
  for (const size of LANDSCAPES) {
    await page.setViewportSize(size);
    for (const path of ['/account', '/forbidden', '/users', '/users/4']) {
      await open(page, path);
      for (const element of await overflowingElements(page)) {
        problems.push(`${size.width}×${size.height} ${path} : ${element}`);
      }
    }
    if (size.width < 900) {
      await page.getByRole('button', { name: 'Ouvrir le menu' }).click();
      await settle(page);
      for (const element of await overflowingElements(page)) {
        problems.push(`${size.width}×${size.height} menu : ${element}`);
      }
    }
  }
  expect(problems, problems.join('\n')).toEqual([]);
});

test('200 % zoom (640 px at pixel density 2)', async ({ browser }) => {
  const context = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
    viewport: { width: 640, height: 450 },
    deviceScaleFactor: 2,
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  const { actor, team } = longTeam();
  await mockApi(page, actor);
  await mockTeam(page, team);
  const problems: string[] = [];
  for (const path of ['/account', '/forbidden', '/page-inconnue', '/users', '/users/4']) {
    await open(page, path);
    for (const element of await overflowingElements(page)) {
      problems.push(`${path} : ${element}`);
    }
  }
  await page.unrouteAll();
  await mockApi(page, null);
  for (const path of ['/login', '/forgot-password', '/reset-password']) {
    await open(page, path);
    for (const element of await overflowingElements(page)) {
      problems.push(`${path} : ${element}`);
    }
  }
  await context.close();
  expect(problems, problems.join('\n')).toEqual([]);
});

test('accommodations screens, from 320 to 2560 px', async ({ page }) => {
  await mockApi(page, LONG_USER);
  await mockAccommodations(page, longAccommodations());
  await serveSitePhotos(page);
  const problems: string[] = [];

  await open(page, '/accommodations');
  await expect(page.locator('.room__img').first()).toBeVisible();
  problems.push(...(await sweep(page, 'hébergements')));

  await page.locator('.room').first().getByRole('checkbox').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.waitForTimeout(300);
  problems.push(...(await sweep(page, 'masquer')));
  await page.keyboard.press('Escape');

  await open(page, '/accommodations/1');
  await expect(page.locator('.ph img').first()).toBeVisible();
  await page.locator('button.eq-ico').first().click();
  await page.locator('.alts summary').click();
  problems.push(...(await sweep(page, 'fiche chambre')));

  await open(page, '/accommodations/6');
  await expect(page.locator('.package__line').first()).toBeVisible();
  await page.locator('.package__input').nth(2).fill('900000');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.locator('.save-bar__status')).toHaveText('Corrigez les champs signalés.');
  problems.push(...(await sweep(page, 'fiche studio avec erreurs')));
  expect(problems, problems.join('\n')).toEqual([]);
});

/**
 * Lignes où le nom chevauche le prix, à la largeur actuelle. Compare les boîtes des lignes de
 * texte réelles (getClientRects) des deux côtés : un prix qui déborde de sa boîte compte aussi.
 */
function overlappingPrices(
  page: Page,
  row: string,
  name: string,
  price: string,
): Promise<string[]> {
  return page.evaluate(
    ({ row, name, price }) => {
      const hits: string[] = [];
      for (const line of document.querySelectorAll(row)) {
        const label = line.querySelector(name);
        const amount = line.querySelector(price);
        if (!label || !amount) {
          continue;
        }
        const lines = (element: Element) => {
          const range = document.createRange();
          range.selectNodeContents(element);
          return [...range.getClientRects()].filter((box) => box.width > 0);
        };
        const prices = lines(amount);
        const crosses = lines(label).some((box) =>
          prices.some(
            (target) =>
              box.left < target.right - 0.5 &&
              target.left < box.right - 0.5 &&
              box.top < target.bottom - 0.5 &&
              target.top < box.bottom - 0.5,
          ),
        );
        if (crosses) {
          hits.push(`« ${label.textContent?.trim()} » chevauche « ${amount.textContent?.trim()} »`);
        }
      }
      return hits;
    },
    { row, name, price },
  );
}

/** Balayage 320 → 2560 px : débordements de l'écran et noms qui chevauchent le prix. */
async function sweepPrices(
  page: Page,
  label: string,
  selectors: { row: string; name: string; price: string },
): Promise<string[]> {
  const problems = await sweep(page, label);
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    await settle(page);
    for (const hit of await overlappingPrices(
      page,
      selectors.row,
      selectors.name,
      selectors.price,
    )) {
      problems.push(`${label}, ${width} px : ${hit}`);
    }
  }
  return problems;
}

test('extras screen and its site preview, from 320 to 2560 px, names never over prices', async ({
  page,
}) => {
  await mockApi(page, LONG_USER);
  await mockExtras(page, longExtras());
  const problems: string[] = [];

  await open(page, '/extras');
  await expect(page.locator('.extra').first()).toBeVisible();
  problems.push(
    ...(await sweepPrices(page, 'services', {
      row: '.extra',
      name: '.extra__names',
      price: '.extra__price',
    })),
  );

  // Aperçu : le cas signalé (« VOITURE AVEC CHAUFFEUR » sur « 25 000 FCFA / jour »).
  await open(page, '/extras?vue=apercu');
  await expect(page.locator('.svc').first()).toBeVisible();
  problems.push(
    ...(await sweepPrices(page, 'aperçu', {
      row: '.svc',
      name: '.svc__txt',
      price: '.svc__price',
    })),
  );

  await open(page, '/extras');
  await page.getByRole('button', { name: '+ Ajouter un service' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Ajouter le service' }).click();
  await expect(page.getByRole('dialog').locator('.form-error').first()).toBeVisible();
  problems.push(...(await sweep(page, 'fenêtre avec erreurs')));
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: /^Supprimer Voiture avec chauffeur/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Supprimer' }).click();
  await expect(page.getByRole('dialog')).toContainText('Masquer à la place');
  problems.push(...(await sweep(page, 'suppression refusée')));
  expect(problems, problems.join('\n')).toEqual([]);
});

test('settings screen, both tabs, from 320 to 2560 px', async ({ page }) => {
  await mockApi(page, LONG_USER);
  await mockSettings(page, longSettings());
  const problems: string[] = [];
  const save = page.locator('.save-bar').getByRole('button', { name: 'Enregistrer' });

  await open(page, '/settings');
  await expect(page.locator('.save-bar')).toBeVisible();
  problems.push(...(await sweep(page, 'paramètres, hôtel')));

  // Erreurs sous les champs.
  await page.locator('input[type="tel"]').first().fill('abc');
  await save.click();
  await expect(page.locator('.field .form-error').first()).toBeVisible();
  problems.push(...(await sweep(page, 'paramètres, erreurs')));
  await page.locator('.save-bar').getByRole('button', { name: 'Annuler' }).click();

  // Récapitulatif avec une très longue adresse à retaper.
  await page.locator('input[type="email"]').fill(`nouvelle.${LONG_EMAIL}`);
  await save.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.waitForTimeout(300);
  problems.push(...(await sweep(page, 'paramètres, récapitulatif')));
  await page.keyboard.press('Escape');
  await page.locator('.save-bar').getByRole('button', { name: 'Annuler' }).click();

  await open(page, '/settings?vue=email');
  await expect(page.locator('.mail__text')).toBeVisible();
  problems.push(...(await sweep(page, 'paramètres, e-mail de confirmation')));
  expect(problems, problems.join('\n')).toEqual([]);
});

test('dashboard, every block and long texts, from 320 to 2560 px', async ({ page }) => {
  await mockApi(page, LONG_USER);
  await mockDashboard(page, longDashboard(), LONG_USER);
  const problems: string[] = [];

  await open(page, '/dashboard');
  await expect(page.locator('a.arrival').first()).toBeVisible();
  await expect(page.locator('.cell').first()).toBeVisible();
  problems.push(...(await sweep(page, 'tableau de bord')));

  // Nombre impair d'indicateurs (sans messages) : le dernier prend toute la largeur.
  const noMessages = { ...LONG_USER, permissions: ['dashboard.view', 'reservations.manage'] };
  await page.unrouteAll();
  await mockApi(page, noMessages);
  await mockDashboard(page, longDashboard(), noMessages);
  await open(page, '/dashboard');
  await expect(page.locator('.kpi')).toHaveCount(3);
  problems.push(...(await sweep(page, 'tableau de bord, 3 indicateurs')));
  expect(problems, problems.join('\n')).toEqual([]);
});
