/**
 * Écran Hébergements sur l'API de test (base rysara_verif), avec de vraies données :
 * - liste : une carte par hébergement, entrée du menu, photos servies depuis le template ;
 * - ordre : flèche « Reculer » enregistrée tout de suite, puis remise en place ;
 * - visibilité : masquer demande confirmation et retire l'hébergement du site (liste publique et
 *   fiche 404) ; la remise en ligne est immédiate ;
 * - fiche : textes FR/EN, surface, prix, équipement ajouté avec son icône, photo principale
 *   changée, le tout enregistré par la barre noire et relu dans l'API ;
 * - vérifications avant envoi (onglet English ouvert sur l'erreur), « Annuler », confirmation
 *   avant de quitter une fiche modifiée ;
 * - personne avec accommodations.pricing seulement : textes grisés, prix modifiables, ni ordre ni
 *   case « En ligne ».
 *
 * Tout passe par l'API de test ; chaque valeur changée est remise comme avant à la fin.
 * Données en @example.com.
 */
import { Browser, BrowserContext, Page } from '@playwright/test';
import { ApiSession } from '../support/api-session';
import { SUPERADMIN, loginAs, superadminPassword, uniqueEmail } from '../support/auth';
import { E2E } from '../support/env';
import { PageProblems, expect, test, watchContext } from '../support/fixtures';
import { serveSitePhotos } from '../support/mock-accommodations';
import { Account, createAccount } from '../support/team';
import { VIEWPORTS } from '../support/viewports';

test.describe.configure({ mode: 'serial' });

interface Photo {
  readonly id: number;
  readonly path: string;
  readonly altFr: string | null;
  readonly altEn: string | null;
  readonly isCover: boolean;
}

interface Amenity {
  readonly labelFr: string;
  readonly labelEn: string;
  readonly icon: string | null;
}

interface Accommodation {
  readonly id: number;
  readonly slug: string;
  readonly category: 'ROOM' | 'STUDIO';
  readonly isPublished: boolean;
  readonly nameFr: string;
  readonly nameEn: string;
  readonly introEn: string;
  readonly viewFr: string;
  readonly surfaceArea: number;
  readonly nightlyRate: number | null;
  readonly photos: readonly Photo[];
  readonly amenities: readonly Amenity[];
}

let admin: ApiSession;
let initial: Accommodation[];
let room: Accommodation;
let pricer: Account;
const pages = {} as Record<'superadmin' | 'pricer', Page>;
const contexts: BrowserContext[] = [];
const problems: PageProblems = { cspViolations: [], pageErrors: [] };

async function openBrowser(browser: Browser, email: string, password: string): Promise<Page> {
  const context = await browser.newContext({
    baseURL: E2E.boUrl,
    viewport: VIEWPORTS.desktop,
    locale: 'fr-FR',
    timezoneId: 'Africa/Dakar',
  });
  contexts.push(context);
  await watchContext(context, problems);
  const page = await context.newPage();
  await serveSitePhotos(page);
  await loginAs(page, email, password);
  return page;
}

function list(): Promise<Accommodation[]> {
  return admin.json<Accommodation[]>('GET', '/admin/accommodations');
}

function read(id: number): Promise<Accommodation> {
  return admin.json<Accommodation>('GET', `/admin/accommodations/${id}`);
}

/** Slugs de la liste publique du site (hébergements en ligne seulement). */
async function publicSlugs(): Promise<string[]> {
  const response = await fetch(`${E2E.apiUrl}/accommodations`);
  expect(response.ok).toBe(true);
  return ((await response.json()) as { slug: string }[]).map(({ slug }) => slug);
}

async function openSheet(page: Page, item: Accommodation): Promise<void> {
  await page.goto(`/accommodations/${item.id}`);
  await expect(page.getByRole('heading', { level: 1, name: item.nameFr })).toBeVisible();
}

/** Case d'un champ par son libellé : le `.field` le plus intérieur (les blocs en contiennent). */
function field(page: Page, label: string) {
  return page
    .locator('.field:not(:has(.field))', { has: page.locator('.lbl', { hasText: label }) })
    .locator('input, textarea, select');
}

test.beforeAll(async ({ browser }, testInfo) => {
  testInfo.setTimeout(300_000);
  admin = new ApiSession(SUPERADMIN.email, superadminPassword());
  initial = await list();
  room = initial.find(
    (item) => item.category === 'ROOM' && item.isPublished && item.photos.length >= 2,
  )!;
  expect(room, 'a published room with 2 photos or more in the seed').toBeDefined();

  pricer = await createAccount(
    admin,
    {
      firstName: 'Moussa',
      lastName: 'Diallo',
      email: uniqueEmail('moussa.diallo'),
      permissions: ['accommodations.pricing'],
    },
    true,
  );
  pages.superadmin = await openBrowser(browser, SUPERADMIN.email, superadminPassword());
  pages.pricer = await openBrowser(browser, pricer.email, pricer.password!);
});

test.afterAll(async () => {
  // Remise en état : ordre, visibilité, textes, prix, équipements, photo principale.
  await admin.json('PUT', '/admin/accommodations/order', { ids: initial.map(({ id }) => id) });
  for (const before of initial) {
    const now = await read(before.id);
    if (now.isPublished !== before.isPublished) {
      await admin.json('PATCH', `/admin/accommodations/${before.id}/visibility`, {
        isPublished: before.isPublished,
      });
    }
  }
  await admin.json('PATCH', `/admin/accommodations/${room.id}/content`, {
    introEn: room.introEn,
    viewFr: room.viewFr,
    surfaceArea: room.surfaceArea,
  });
  await admin.json('PATCH', `/admin/accommodations/${room.id}/pricing`, {
    nightlyRate: room.nightlyRate,
  });
  await admin.json('PUT', `/admin/accommodations/${room.id}/amenities`, {
    amenities: room.amenities.map(({ labelFr, labelEn, icon }) => ({ labelFr, labelEn, icon })),
  });
  const cover = room.photos.find((photo) => photo.isCover);
  if (cover) {
    await admin.json('PATCH', `/admin/accommodations/${room.id}/photos/${cover.id}`, {
      isCover: true,
    });
  }
  await admin.json('PUT', `/admin/accommodations/${room.id}/photos/order`, {
    ids: room.photos.map(({ id }) => id),
  });

  await Promise.all(contexts.map((context) => context.close()));
  expect(problems.cspViolations, 'CSP violations').toEqual([]);
  expect(problems.pageErrors, 'uncaught page errors').toEqual([]);
});

test('list: one card per accommodation, menu entry, photos from the site', async () => {
  const page = pages.superadmin;
  await page.goto('/account');
  await page.locator('.side__nav').getByRole('link', { name: 'Hébergements' }).click();
  await expect(page).toHaveURL(/\/accommodations$/);
  await expect(page).toHaveTitle('Hébergements · Back-office Rysara');
  await expect(page.locator('.room__name')).toHaveText(initial.map(({ nameFr }) => nameFr));
  await expect(page.locator('.room.is-hidden')).toHaveCount(
    initial.filter(({ isPublished }) => !isPublished).length,
  );
  // La photo principale vient du site (servie ici depuis le template).
  const image = page.locator('.room__img').first();
  await expect(image).toHaveAttribute('src', /^https:\/\/www\.example\.com\/assets\//);
  expect(await image.evaluate((img: HTMLImageElement) => img.complete)).toBe(true);
});

test('order: one arrow, saved at once', async () => {
  const page = pages.superadmin;
  await page.goto('/accommodations');
  const [first, second] = initial;
  await page.getByRole('button', { name: `Reculer ${first!.nameFr} dans la liste` }).click();
  await expect(page.locator('.toast')).toContainText(`${first!.nameFr} déplacé en position 2`);
  await expect(page.locator('.room__name').nth(0)).toHaveText(second!.nameFr);
  expect((await list()).slice(0, 2).map(({ id }) => id)).toEqual([second!.id, first!.id]);

  await page.getByRole('button', { name: `Avancer ${first!.nameFr} dans la liste` }).click();
  await expect(page.locator('.room__name').nth(0)).toHaveText(first!.nameFr);
  // Ordre affiché tout de suite : l'API n'est lue qu'une fois l'enregistrement confirmé.
  await expect(page.locator('.toast')).toContainText(`${first!.nameFr} déplacé en position 1`);
  expect((await list()).map(({ id }) => id)).toEqual(initial.map(({ id }) => id));
});

test('visibility: hiding asks first and removes the accommodation from the site', async () => {
  const page = pages.superadmin;
  await page.goto('/accommodations');
  const card = page.locator('.room', { hasText: room.nameFr });
  await card.getByRole('checkbox').click();
  const dialog = page.getByRole('dialog', { name: `Masquer ${room.nameFr} ?` });
  await expect(dialog).toContainText('Il disparaît partout sur le site');
  await expect(card.getByRole('checkbox')).toBeChecked();
  await dialog.getByRole('button', { name: 'Masquer' }).click();
  await expect(page.locator('.toast')).toContainText(`${room.nameFr} masqué du site`);
  await expect(card).toHaveClass(/is-hidden/);

  expect(await publicSlugs()).not.toContain(room.slug);
  expect((await fetch(`${E2E.apiUrl}/accommodations/${room.slug}`)).status).toBe(404);

  await card.getByRole('checkbox').click();
  await expect(page.locator('.toast')).toContainText(`${room.nameFr} de nouveau en ligne`);
  await expect(card.getByRole('checkbox')).toBeChecked();
  expect(await publicSlugs()).toContain(room.slug);
});

test('sheet: texts, surface, price, amenity and main photo saved with one button', async () => {
  const page = pages.superadmin;
  await openSheet(page, room);
  await expect(page.locator('.save-bar__status')).toHaveText('Aucune modification');

  await field(page, 'Vue').fill('Vue sur le jardin tropical');
  await field(page, 'Surface (m²)').fill(String(room.surfaceArea + 1));
  await field(page, 'Prix par nuit (FCFA)').fill(String((room.nightlyRate ?? 100000) + 1000));
  await page.getByRole('tab', { name: 'English' }).click();
  await field(page, 'Introduction (English)').fill('A calm room, checked by the tests.');

  await field(page, 'Nouvel équipement (français)').fill('Coffre-fort');
  await field(page, 'New amenity (English)').fill('Safe');
  await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await page.getByRole('button', { name: "Choisir l'icône de « Safe »" }).click();
  await page.locator('.eq-pick .eq-choice').first().click();

  await page.getByRole('button', { name: 'Mettre la photo 2 en photo principale' }).click();
  await expect(page.locator('.save-bar__status')).toHaveText('Modifications non enregistrées');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.locator('.toast')).toContainText('Modifications enregistrées');
  await expect(page.locator('.save-bar__status')).toHaveText('Aucune modification');

  const saved = await read(room.id);
  expect(saved.viewFr).toBe('Vue sur le jardin tropical');
  expect(saved.introEn).toBe('A calm room, checked by the tests.');
  expect(saved.surfaceArea).toBe(room.surfaceArea + 1);
  expect(saved.nightlyRate).toBe((room.nightlyRate ?? 100000) + 1000);
  expect(saved.amenities.at(-1)).toMatchObject({ labelFr: 'Coffre-fort', labelEn: 'Safe' });
  expect(saved.amenities.at(-1)?.icon).not.toBeNull();
  const second = [...room.photos].sort((a, b) => Number(b.isCover) - Number(a.isCover))[1]!;
  expect(saved.photos.find((photo) => photo.isCover)?.id).toBe(second.id);
});

test('sheet: checks before sending, cancel, and confirmation before leaving', async () => {
  const page = pages.superadmin;
  await openSheet(page, room);
  await page.getByRole('tab', { name: 'English' }).click();
  await field(page, 'Name (English)').fill(' ');
  await page.getByRole('tab', { name: 'Français' }).click();
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByRole('tab', { name: /English/ })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.field', { hasText: 'Name (English)' })).toContainText(
    'Ce champ est obligatoire.',
  );
  await expect(page.locator('.save-bar__status')).toHaveText('Corrigez les champs signalés.');

  await page.getByRole('button', { name: 'Annuler' }).click();
  await expect(field(page, 'Name (English)')).toHaveValue(room.nameEn);

  await field(page, 'Name (English)').fill('Changed name');
  await page.getByRole('link', { name: '← Tous les hébergements' }).click();
  const leave = page.getByRole('dialog', { name: 'Quitter sans enregistrer ?' });
  await expect(leave).toBeVisible();
  await leave.getByRole('button', { name: 'Annuler' }).click();
  await expect(page).toHaveURL(new RegExp(`/accommodations/${room.id}$`));
  await page.getByRole('link', { name: '← Tous les hébergements' }).click();
  await leave.getByRole('button', { name: 'Quitter' }).click();
  await expect(page).toHaveURL(/\/accommodations$/);
  expect((await read(room.id)).nameEn).toBe(room.nameEn);
});

test('pricing only: texts read-only, prices editable, no order nor visibility', async () => {
  const page = pages.pricer;
  await page.goto('/accommodations');
  await expect(page.locator('.room__name').first()).toBeVisible();
  await expect(page.locator('.room__arrow')).toHaveCount(0);
  await expect(page.locator('.room').getByRole('checkbox')).toHaveCount(0);

  await openSheet(page, room);
  await expect(field(page, 'Nom affiché')).toBeDisabled();
  await expect(field(page, 'Surface (m²)')).toBeDisabled();
  await expect(field(page, 'Prix par nuit (FCFA)')).toBeEnabled();
  await expect(page.locator('.eq-add')).toHaveCount(0);
  await expect(page.locator('.ph__bar')).toHaveCount(0);
});
