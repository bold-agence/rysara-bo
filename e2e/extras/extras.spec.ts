/**
 * Écran Services sur l'API de test (base rysara_verif), avec de vraies données :
 * - liste : une ligne par service, entrée du menu, prix de l'API ;
 * - onglets : « Aperçu sur le site » gardé dans l'adresse (?vue=apercu), même liste et même ordre
 *   que la route publique `GET /extras` (étape 1 de la réservation) ;
 * - ajout : vérifications avant envoi, service créé masqué en fin de liste, absent du site ;
 *   « En ligne » le publie tout de suite ;
 * - modification : passage « sur demande » (prix effacé par l'API) puis retour à un prix ;
 * - ordre : flèche « Descendre » enregistrée tout de suite, puis remise en place ;
 * - pages : 10 services par page (services de remplissage ajoutés au besoin) ; les flèches passent
 *   d'une page à l'autre (le dernier de la page 1 descend en tête de la page 2, puis remonte), la
 *   page suit le service et le focus reste sur sa flèche ;
 * - suppression : confirmée, le service disparaît de l'API ; refus EXTRA_IN_USE (simulé : la base
 *   de test peut n'avoir aucune réservation avec service) → « Masquer à la place » par la vraie API ;
 * - personne sans extras.manage : pas d'entrée de menu, « Accès refusé ».
 *
 * La personne connectée n'a que extras.manage. Chaque service ajouté est supprimé à la fin, l'ordre
 * et la visibilité remis comme avant. Données en @example.com.
 */
import { Browser, BrowserContext, Page } from '@playwright/test';
import { ApiSession } from '../support/api-session';
import { SUPERADMIN, loginAs, superadminPassword, uniqueEmail } from '../support/auth';
import { E2E } from '../support/env';
import { PageProblems, expect, test, watchContext } from '../support/fixtures';
import { Account, createAccount } from '../support/team';
import { VIEWPORTS } from '../support/viewports';

test.describe.configure({ mode: 'serial' });

interface Extra {
  readonly id: number;
  readonly code: string;
  readonly isPublished: boolean;
  readonly nameFr: string;
  readonly nameEn: string;
  readonly descriptionFr: string;
  readonly descriptionEn: string;
  readonly price: number | null;
  readonly billing: 'FLAT' | 'PER_NIGHT' | 'PER_DAY';
  readonly onRequest: boolean;
}

interface PublicExtra {
  readonly code: string;
  readonly name: { readonly fr: string };
  readonly price: number | null;
}

let admin: ApiSession;
let initial: Extra[];
let manager: Account;
let outsider: Account;
const created: number[] = [];
const pages = {} as Record<'manager' | 'outsider', Page>;
const contexts: BrowserContext[] = [];
const problems: PageProblems = { cspViolations: [], pageErrors: [] };

/** Nom unique : plusieurs passages ne se gênent pas. */
const RUN = Date.now().toString(36);
const NAME = `Navette plage ${RUN}`;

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
  await loginAs(page, email, password);
  return page;
}

function list(): Promise<Extra[]> {
  return admin.json<Extra[]>('GET', '/admin/extras');
}

/** Services de l'étape 1 de la réservation du site (en ligne seulement). */
async function publicExtras(): Promise<PublicExtra[]> {
  const response = await fetch(`${E2E.apiUrl}/extras`);
  expect(response.ok).toBe(true);
  return (await response.json()) as PublicExtra[];
}

function field(page: Page, label: string) {
  return page
    .locator('dialog[open] .field', { has: page.locator('.lbl', { hasText: label }) })
    .locator('input, select');
}

/** Lignes par page de la liste (LIST_PAGE_SIZE du back-office). */
const PAGE_SIZE = 10;

/** Ouvre la page de la liste où se trouve le service (ordre de GET /admin/extras). */
async function goToExtra(page: Page, id: number): Promise<void> {
  const index = (await list()).findIndex((extra) => extra.id === id);
  expect(index, `service ${id} in GET /admin/extras`).toBeGreaterThanOrEqual(0);
  const number = Math.floor(index / PAGE_SIZE) + 1;
  await page.goto(number > 1 ? `/extras?page=${number}` : '/extras');
}

function row(page: Page, name: string) {
  return page.locator('.extra', { has: page.locator('.extra__fr', { hasText: name }) });
}

test.beforeAll(async ({ browser }, testInfo) => {
  testInfo.setTimeout(300_000);
  admin = new ApiSession(SUPERADMIN.email, superadminPassword());
  initial = await list();
  expect(initial.length, 'services in the seed').toBeGreaterThanOrEqual(2);
  expect(initial.length, 'room left for one more service').toBeLessThan(50);

  manager = await createAccount(
    admin,
    {
      firstName: 'Awa',
      lastName: 'Ndiaye',
      email: uniqueEmail('awa.ndiaye'),
      permissions: ['extras.manage'],
    },
    true,
  );
  outsider = await createAccount(
    admin,
    {
      firstName: 'Ibrahima',
      lastName: 'Fall',
      email: uniqueEmail('ibrahima.fall'),
      permissions: ['reservations.view'],
    },
    true,
  );
  pages.manager = await openBrowser(browser, manager.email, manager.password!);
  pages.outsider = await openBrowser(browser, outsider.email, outsider.password!);
});

test.afterAll(async () => {
  // Remise en état : services ajoutés supprimés (ou masqués s'ils ont servi), ordre, visibilité.
  for (const id of created) {
    const response = await admin.request('DELETE', `/admin/extras/${id}`);
    if (response.status === 409) {
      await admin.json('PATCH', `/admin/extras/${id}/visibility`, { isPublished: false });
    }
  }
  const now = await list();
  const known = new Set(initial.map(({ id }) => id));
  await admin.json('PUT', '/admin/extras/order', {
    ids: [
      ...initial.map(({ id }) => id),
      ...now.filter(({ id }) => !known.has(id)).map(({ id }) => id),
    ],
  });
  for (const before of initial) {
    const after = now.find(({ id }) => id === before.id);
    if (after && after.isPublished !== before.isPublished) {
      await admin.json('PATCH', `/admin/extras/${before.id}/visibility`, {
        isPublished: before.isPublished,
      });
    }
  }

  await Promise.all(contexts.map((context) => context.close()));
  expect(problems.cspViolations, 'CSP violations').toEqual([]);
  expect(problems.pageErrors, 'uncaught page errors').toEqual([]);
});

test('list: one row per service, menu entry, prices from the API', async () => {
  const page = pages.manager;
  await page.goto('/account');
  await page.locator('.side__nav').getByRole('link', { name: 'Services' }).click();
  await expect(page).toHaveURL(/\/extras$/);
  await expect(page).toHaveTitle('Services · Back-office Rysara');
  // Page 1 : les 10 premiers services.
  const firstPage = initial.slice(0, PAGE_SIZE);
  await expect(page.locator('.extra__fr')).toHaveText(firstPage.map(({ nameFr }) => nameFr));
  await expect(page.locator('.extra.is-hidden')).toHaveCount(
    firstPage.filter(({ isPublished }) => !isPublished).length,
  );
  // « Sur demande » ou un montant en FCFA : jamais un prix calculé par le back-office.
  for (const [index, extra] of firstPage.entries()) {
    const price = page.locator('.extra__price').nth(index);
    if (extra.onRequest) {
      await expect(price).toHaveText('Sur demande');
    } else {
      await expect(price).toContainText('FCFA');
    }
  }
});

test('tabs: the site preview is kept in the address and matches GET /extras', async () => {
  const page = pages.manager;
  await page.goto('/extras');
  await page.getByRole('tab', { name: 'Aperçu sur le site' }).click();
  await expect(page).toHaveURL(/\/extras\?vue=apercu$/);
  await expect(page.getByRole('tab', { name: 'Aperçu sur le site' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  const online = await publicExtras();
  await expect(page.locator('.svc__txt b')).toHaveText(online.map(({ name }) => name.fr));
  await expect(page.locator('.extra')).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole('tab', { name: 'Aperçu sur le site' })).toHaveClass(/is-on/);
  await expect(page.locator('.svc')).toHaveCount(online.length);

  await page.getByRole('tab', { name: 'Services' }).click();
  await expect(page).toHaveURL(/\/extras$/);
  await expect(page.locator('.extra')).toHaveCount(Math.min(PAGE_SIZE, initial.length));
});

test('add: checks first, then the service arrives hidden at the end', async () => {
  const page = pages.manager;
  await page.goto('/extras');
  await page.getByRole('button', { name: '+ Ajouter un service' }).click();
  const dialog = page.locator('dialog[open]');
  await expect(dialog.getByRole('heading', { name: 'Ajouter un service' })).toBeVisible();

  await dialog.getByRole('button', { name: 'Ajouter le service' }).click();
  await expect(dialog.locator('.field .form-error')).toHaveText(
    Array(5).fill('Ce champ est obligatoire.'),
  );

  await field(page, 'Nom (français)').fill(NAME);
  await field(page, 'Nom (anglais)').fill('Beach shuttle');
  await field(page, 'Précision (français)').fill('Aller-retour, par chambre');
  await field(page, 'Précision (anglais)').fill('Return trip, per room');
  await field(page, 'Prix (FCFA)').fill('15 000');
  await expect(field(page, 'Prix (FCFA)')).toHaveValue('15000');
  await field(page, 'Facturation').selectOption('PER_DAY');
  await dialog.getByRole('button', { name: 'Ajouter le service' }).click();

  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(page.locator('.toast')).toContainText(`Service « ${NAME} » ajouté, masqué`);
  await expect(page.locator('.extra__fr').last()).toHaveText(NAME);
  await expect(row(page, NAME)).toHaveClass(/is-hidden/);

  const saved = (await list()).find(({ nameFr }) => nameFr === NAME);
  expect(saved).toMatchObject({
    isPublished: false,
    price: 15000,
    billing: 'PER_DAY',
    onRequest: false,
  });
  created.push(saved!.id);
  expect((await publicExtras()).map(({ code }) => code)).not.toContain(saved!.code);

  // « En ligne » : publié tout de suite, avec le prix de l'API.
  await row(page, NAME).getByRole('checkbox').click();
  await expect(page.locator('.toast')).toContainText(`${NAME} en ligne sur le site`);
  await expect(row(page, NAME).getByRole('checkbox')).toBeChecked();
  const online = (await publicExtras()).find(({ code }) => code === saved!.code);
  expect(online?.price).toBe(15000);
});

test('edit: « sur demande » clears the price, then a price comes back', async () => {
  const page = pages.manager;
  await goToExtra(page, created[0]!);
  await page.getByRole('button', { name: `Modifier ${NAME}` }).click();
  const dialog = page.locator('dialog[open]');
  await expect(dialog.getByRole('heading', { name: 'Modifier le service' })).toBeVisible();
  await expect(field(page, 'Prix (FCFA)')).toHaveValue('15000');

  await dialog.getByText('Sur demande (sans prix affiché)').click();
  await expect(field(page, 'Prix (FCFA)')).toBeDisabled();
  await expect(field(page, 'Prix (FCFA)')).toHaveValue('');
  await dialog.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.locator('.toast')).toContainText('Service mis à jour');
  await expect(row(page, NAME).locator('.extra__price')).toHaveText('Sur demande');
  expect((await list()).find(({ id }) => id === created[0])).toMatchObject({
    onRequest: true,
    price: null,
  });

  await page.getByRole('button', { name: `Modifier ${NAME}` }).click();
  await dialog.getByText('Sur demande (sans prix affiché)').click();
  await dialog.getByRole('button', { name: 'Enregistrer' }).click();
  // Plus de prix : l'erreur s'affiche sous le champ, rien n'est envoyé.
  await expect(dialog.locator('.field .form-error')).toHaveText(['Ce champ est obligatoire.']);
  await field(page, 'Prix (FCFA)').fill('18000');
  await dialog.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(row(page, NAME).locator('.extra__price')).toContainText('18');
  expect((await list()).find(({ id }) => id === created[0])).toMatchObject({
    onRequest: false,
    price: 18000,
  });
});

test('order: one arrow, saved at once', async () => {
  const page = pages.manager;
  await page.goto('/extras');
  const [first, second] = initial;
  await page.getByRole('button', { name: `Descendre ${first!.nameFr} dans la liste` }).click();
  await expect(page.locator('.toast')).toContainText(`${first!.nameFr} déplacé en position 2`);
  await expect(page.locator('.extra__fr').nth(0)).toHaveText(second!.nameFr);
  expect((await list()).slice(0, 2).map(({ id }) => id)).toEqual([second!.id, first!.id]);

  await page.getByRole('button', { name: `Monter ${first!.nameFr} dans la liste` }).click();
  await expect(page.locator('.extra__fr').nth(0)).toHaveText(first!.nameFr);
  // Ordre affiché tout de suite : l'API n'est lue qu'une fois l'enregistrement confirmé.
  await expect(page.locator('.toast')).toContainText(`${first!.nameFr} déplacé en position 1`);
  expect((await list()).slice(0, 2).map(({ id }) => id)).toEqual([first!.id, second!.id]);
});

test('pages: 10 services per page, the arrows go from one page to the next', async () => {
  const page = pages.manager;
  // Au moins 12 services : 2 pages. Remplissage supprimé à la fin (afterAll).
  for (let count = (await list()).length; count < 12; count++) {
    const filler = await admin.json<Extra>('POST', '/admin/extras', {
      // Sans NAME dans le nom : « Supprimer ${NAME} » ne doit trouver qu'un bouton.
      nameFr: `Remplissage ${RUN} n° ${count + 1}`,
      nameEn: `Filler ${count + 1}`,
      descriptionFr: 'Service de test',
      descriptionEn: 'Test service',
      billing: 'FLAT',
      onRequest: true,
    });
    created.push(filler.id);
  }
  const all = await list();
  const tenth = all[PAGE_SIZE - 1]!;
  const eleventh = all[PAGE_SIZE]!;
  const arrow = (direction: 'Monter' | 'Descendre') =>
    page.getByRole('button', { name: `${direction} ${tenth.nameFr} dans la liste`, exact: true });

  await page.goto('/extras');
  await expect(page.locator('.extra')).toHaveCount(PAGE_SIZE);
  const pager = page.getByRole('navigation', { name: 'Pages des services' });
  await expect(pager).toContainText(`1–10 sur ${all.length} services`);

  // Le dernier de la page 1 descend : la page 2 s'ouvre, il y est en tête, focus gardé.
  await arrow('Descendre').click();
  await expect(page.locator('.toast')).toContainText(`${tenth.nameFr} déplacé en position 11`);
  await expect(page).toHaveURL(/\/extras\?page=2$/);
  await expect(page.locator('.extra__fr').first()).toHaveText(tenth.nameFr);
  await expect(arrow('Descendre')).toBeFocused();
  expect((await list()).slice(PAGE_SIZE - 1, PAGE_SIZE + 1).map(({ id }) => id)).toEqual([
    eleventh.id,
    tenth.id,
  ]);

  // Le premier de la page 2 remonte : retour en fin de page 1.
  await arrow('Monter').click();
  await expect(page.locator('.toast')).toContainText(`${tenth.nameFr} déplacé en position 10`);
  await expect(page).toHaveURL(/\/extras$/);
  await expect(page.locator('.extra__fr').last()).toHaveText(tenth.nameFr);
  await expect(arrow('Monter')).toBeFocused();
  expect((await list()).slice(PAGE_SIZE - 1, PAGE_SIZE + 1).map(({ id }) => id)).toEqual([
    tenth.id,
    eleventh.id,
  ]);

  // Pagination commune : bouton « Page 2 », gardé dans l'adresse.
  await pager.getByRole('button', { name: 'Page 2' }).click();
  await expect(page).toHaveURL(/\/extras\?page=2$/);
  await expect(page.locator('.extra__fr').first()).toHaveText(eleventh.nameFr);
  await expect(pager).toContainText(`11–${Math.min(20, all.length)} sur ${all.length} services`);
});

test('delete: refused for a booked service → hide instead; otherwise removed', async () => {
  const page = pages.manager;
  const booked = initial.find(({ isPublished }) => isPublished)!;
  // Refus simulé pour ce seul service ; le masquage, lui, passe par la vraie API.
  await page.route(new RegExp(`/admin/extras/${booked.id}$`), (route) =>
    route.request().method() === 'DELETE'
      ? route.fulfill({
          status: 409,
          contentType: 'application/json',
          body: JSON.stringify({ statusCode: 409, code: 'EXTRA_IN_USE', message: 'EXTRA_IN_USE' }),
        })
      : route.fallback(),
  );
  await goToExtra(page, booked.id);
  await page.getByRole('button', { name: `Supprimer ${booked.nameFr}` }).click();
  const dialog = page.locator('dialog[open]');
  await expect(dialog).toContainText(`Supprimer ${booked.nameFr} ?`);
  await dialog.getByRole('button', { name: 'Supprimer' }).click();
  await expect(dialog).toContainText('il ne peut pas être supprimé');
  await dialog.getByRole('button', { name: 'Masquer à la place' }).click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(row(page, booked.nameFr)).toHaveClass(/is-hidden/);
  expect((await list()).find(({ id }) => id === booked.id)?.isPublished).toBe(false);
  await page.unroute(new RegExp(`/admin/extras/${booked.id}$`));

  await goToExtra(page, created[0]!);
  await page.getByRole('button', { name: `Supprimer ${NAME}` }).click();
  await page.locator('dialog[open]').getByRole('button', { name: 'Supprimer' }).click();
  await expect(page.locator('.toast')).toContainText(`Service « ${NAME} » supprimé`);
  await expect(row(page, NAME)).toHaveCount(0);
  expect((await admin.request('GET', `/admin/extras/${created[0]}`)).status).toBe(404);
  created.shift();
});

test('without extras.manage: no menu entry, access refused', async () => {
  const page = pages.outsider;
  await page.goto('/account');
  await expect(page.locator('.side__nav').getByRole('link', { name: 'Services' })).toHaveCount(0);
  await page.goto('/extras');
  await expect(page.getByText('Accès refusé')).toBeVisible();
});
