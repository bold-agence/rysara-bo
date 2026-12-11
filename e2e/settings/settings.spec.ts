/**
 * Écran Paramètres sur l'API de test (base rysara_verif), avec de vraies données :
 * - entrée du menu, valeurs de l'API, onglet « E-mail de confirmation » gardé dans l'adresse ;
 * - hôtel : horaires et WhatsApp, récapitulatif avant → après, relus dans l'API et dans la route
 *   publique `GET /settings` ;
 * - e-mail de l'hôtel : nouvelle adresse à retaper ; la notification « Nouveau message » d'un
 *   message envoyé par le formulaire public arrive bien à la nouvelle adresse (Mailpit) ;
 * - lettre : variable insérée, aperçu en clair, erreur de variable sous le champ, objet anglais
 *   enregistré et repris par l'aperçu réel d'une réservation (route de l'API) ;
 * - règle WhatsApp (variable {whatsapp} sans numéro) refusée avant l'envoi ;
 * - confirmation avant de quitter avec des modifications non enregistrées ;
 * - personne sans settings.manage : pas d'entrée de menu, « Accès refusé ».
 *
 * La personne connectée n'a que settings.manage. Tous les paramètres sont remis comme avant à la
 * fin. Données en @example.com.
 */
import { Browser, BrowserContext, Page } from '@playwright/test';
import { ApiSession } from '../support/api-session';
import { SUPERADMIN, loginAs, superadminPassword, uniqueEmail } from '../support/auth';
import { E2E } from '../support/env';
import { PageProblems, expect, test, watchContext } from '../support/fixtures';
import { waitForMatchingMail } from '../support/mailpit';
import { Account, createAccount } from '../support/team';
import { VIEWPORTS } from '../support/viewports';

test.describe.configure({ mode: 'serial' });

interface Settings {
  readonly name: string;
  readonly address: string;
  readonly phone: string;
  readonly whatsapp: string | null;
  readonly email: string;
  readonly checkInTime: string;
  readonly checkOutTime: string;
  readonly confirmationSubjectFr: string;
  readonly confirmationSubjectEn: string;
  readonly confirmationLetterFr: string;
  readonly confirmationLetterEn: string;
}

const EDITABLE: readonly (keyof Settings)[] = [
  'name',
  'address',
  'phone',
  'whatsapp',
  'email',
  'checkInTime',
  'checkOutTime',
  'confirmationSubjectFr',
  'confirmationSubjectEn',
  'confirmationLetterFr',
  'confirmationLetterEn',
];

let admin: ApiSession;
let initial: Settings;
let manager: Account;
let outsider: Account;
const pages = {} as Record<'manager' | 'outsider', Page>;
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
  await loginAs(page, email, password);
  return page;
}

function read(): Promise<Settings> {
  return admin.json<Settings>('GET', '/admin/settings');
}

function field(page: Page, label: string) {
  return page
    .locator('.field', { has: page.locator('.lbl', { hasText: new RegExp(`^${label}$`) }) })
    .locator('input, textarea');
}

async function openReview(page: Page) {
  await page.locator('.save-bar').getByRole('button', { name: 'Enregistrer' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText("Vérifiez avant d'enregistrer");
  return dialog;
}

test.beforeAll(async ({ browser }, testInfo) => {
  testInfo.setTimeout(300_000);
  admin = new ApiSession(SUPERADMIN.email, superadminPassword());
  initial = await read();
  manager = await createAccount(
    admin,
    {
      firstName: 'Fatou',
      lastName: 'Sarr',
      email: uniqueEmail('fatou.sarr'),
      permissions: ['settings.manage'],
    },
    true,
  );
  outsider = await createAccount(
    admin,
    {
      firstName: 'Cheikh',
      lastName: 'Diop',
      email: uniqueEmail('cheikh.diop'),
      permissions: ['reservations.view'],
    },
    true,
  );
  pages.manager = await openBrowser(browser, manager.email, manager.password!);
  pages.outsider = await openBrowser(browser, outsider.email, outsider.password!);
});

test.afterAll(async () => {
  // Remise en état : chaque champ modifiable reprend sa valeur de départ (la règle WhatsApp est
  // vérifiée sur l'ensemble envoyé, donc tout part en une fois).
  await admin.json(
    'PATCH',
    '/admin/settings',
    Object.fromEntries(EDITABLE.map((key) => [key, initial[key]])),
  );
  await Promise.all(contexts.map((context) => context.close()));
  expect(problems.cspViolations, 'CSP violations').toEqual([]);
  expect(problems.pageErrors, 'uncaught page errors').toEqual([]);
});

test('menu entry, values from the API, e-mail tab kept in the address', async () => {
  const page = pages.manager;
  await page.goto('/account');
  await page.locator('.side__nav').getByRole('link', { name: 'Paramètres' }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page).toHaveTitle('Paramètres · Back-office Rysara');
  await expect(field(page, "Nom de l'hôtel")).toHaveValue(initial.name);
  await expect(field(page, "E-mail de l'hôtel")).toHaveValue(initial.email);
  await expect(field(page, 'Arrivée à partir de')).toHaveValue(initial.checkInTime);
  await expect(page.locator('.save-bar__status')).toHaveText('Aucune modification');

  await page.getByRole('tab', { name: 'E-mail de confirmation' }).click();
  await expect(page).toHaveURL(/\/settings\?vue=email$/);
  await expect(field(page, 'Objet \\(français\\)')).toHaveValue(initial.confirmationSubjectFr);
  await page.reload();
  await expect(page.getByRole('tab', { name: 'E-mail de confirmation' })).toHaveClass(/is-on/);
});

test('hotel: hours and WhatsApp, recap before → after, read back by the site route', async () => {
  const page = pages.manager;
  await page.goto('/settings');
  await field(page, 'Arrivée à partir de').fill('14:00');
  await field(page, 'Départ avant').fill('11:30');
  await field(page, 'WhatsApp').fill('+221 70 000 00 01');
  await expect(page.locator('.save-bar__status')).toHaveText('Modifications non enregistrées');

  const dialog = await openReview(page);
  await expect(dialog.getByRole('heading')).toHaveText('Enregistrer 3 modifications ?');
  await expect(dialog.locator('.change__after')).toHaveText([
    '+221 70 000 00 01',
    '14:00',
    '11:30',
  ]);
  await dialog.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.locator('.toast')).toContainText('Paramètres enregistrés');
  await expect(page.locator('.save-bar__status')).toHaveText('Aucune modification');

  expect(await read()).toMatchObject({
    checkInTime: '14:00',
    checkOutTime: '11:30',
    whatsapp: '+221 70 000 00 01',
  });
  const response = await fetch(`${E2E.apiUrl}/settings`);
  expect(await response.json()).toMatchObject({ checkInTime: '14:00', checkOutTime: '11:30' });
});

test('hotel e-mail: typed again, then the notifications arrive at the new address', async () => {
  const page = pages.manager;
  const email = uniqueEmail('reception');
  await page.goto('/settings');
  await field(page, "E-mail de l'hôtel").fill(email.toUpperCase());
  const dialog = await openReview(page);
  await expect(dialog).toContainText(`${email} reçoit les e-mails « Nouvelle demande »`);
  const submit = dialog.getByRole('button', { name: 'Enregistrer' });
  await expect(submit).toBeDisabled();
  const retype = dialog.getByLabel('Retapez la nouvelle adresse');
  await expect(retype).toBeFocused();
  await retype.fill('autre@example.com');
  await expect(dialog).toContainText('Les deux adresses ne sont pas les mêmes.');
  await expect(submit).toBeDisabled();
  await retype.fill(email);
  await submit.click();
  await expect(page.locator('.toast')).toContainText('Paramètres enregistrés');
  expect((await read()).email).toBe(email);

  // Un message du formulaire public : la notification part à la nouvelle adresse.
  const since = new Date();
  const fullName = 'Ndèye Faye';
  const response = await fetch(`${E2E.apiUrl}/messages`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      fullName,
      email: uniqueEmail('ndeye.faye'),
      subject: 'OTHER',
      body: 'Bonjour, avez-vous un parking ?',
      language: 'fr',
    }),
  });
  expect(response.status).toBe(201);
  await waitForMatchingMail(
    `to:"${email}"`,
    (subject) => subject.startsWith('Nouveau message') && subject.endsWith(fullName),
    since,
  );
});

test('letter: variable inserted, live preview, error under the field, real preview', async () => {
  const page = pages.manager;
  await page.goto('/settings?vue=email');
  const letter = field(page, 'Lettre \\(français\\)');
  await letter.click();
  await letter.press('Control+End');
  await page.getByRole('button', { name: 'Insérer « Nom du client » dans la lettre' }).click();
  await expect(letter).toHaveValue(/\{lastName\}$/);
  await expect(page.locator('.mail__text')).toContainText('[Nom du client]');

  // Variable inconnue : refusée avant l'envoi, onglet Français marqué.
  await letter.fill('Bonjour {prenom},\n\n{summary}');
  await page.locator('.save-bar').getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.field .form-error')).toHaveText(
    'Ce texte contient une variable inconnue.',
  );
  await page.locator('.save-bar').getByRole('button', { name: 'Annuler' }).click();

  // Objet anglais enregistré, puis repris par l'aperçu réel d'une réservation en anglais.
  await page.getByRole('tab', { name: 'English' }).click();
  const subject = `Your stay {reference} is confirmed · ${Date.now().toString(36)}`;
  await field(page, 'Objet \\(anglais\\)').fill(subject);
  const summary = page.getByRole('button', {
    name: "Insérer « Récapitulatif du séjour » dans l'objet",
  });
  await expect(summary).toBeDisabled();
  const dialog = await openReview(page);
  await expect(dialog.locator('.change__after')).toHaveText([subject]);
  await dialog.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.locator('.toast')).toContainText('Paramètres enregistrés');
  expect((await read()).confirmationSubjectEn).toBe(subject);

  const { items } = await admin.json<{ items: { reference: string }[] }>(
    'GET',
    '/admin/reservations?perPage=100',
  );
  let checked = false;
  for (const { reference } of items) {
    const preview = await admin.json<{ language: string; subject: string }>(
      'GET',
      `/admin/reservations/${reference}/confirmation-preview`,
    );
    if (preview.language === 'en') {
      expect(preview.subject).toBe(subject.replace('{reference}', reference));
      checked = true;
      break;
    }
  }
  if (!checked) {
    test.info().annotations.push({
      type: 'skipped check',
      description: 'no English reservation in the seed: real preview not compared',
    });
  }
});

test('WhatsApp rule: emptied while a letter uses {whatsapp}, refused before sending', async () => {
  const page = pages.manager;
  await page.goto('/settings?vue=email');
  const letter = field(page, 'Lettre \\(français\\)');
  await letter.fill(`${initial.confirmationLetterFr}\nWhatsApp : {whatsapp}`);
  await page.getByRole('tab', { name: 'Hôtel' }).click();
  await field(page, 'WhatsApp').fill('');
  await page.locator('.save-bar').getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.locator('.field .form-error')).toHaveText(
    'Cette valeur est utilisée dans une lettre.',
  );
  await expect(
    page.getByRole('tab', { name: /E-mail de confirmation/ }).locator('.dot'),
  ).toHaveCount(1);
  await page.locator('.save-bar').getByRole('button', { name: 'Annuler' }).click();
});

test('leaving with unsaved changes asks first', async () => {
  const page = pages.manager;
  await page.goto('/settings');
  await field(page, 'Adresse').fill('Adresse modifiée');
  await page.getByRole('link', { name: 'Mon compte' }).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Quitter sans enregistrer ?');
  await dialog.getByRole('button', { name: 'Annuler' }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await page.getByRole('link', { name: 'Mon compte' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Quitter' }).click();
  await expect(page).toHaveURL(/\/account$/);
  expect((await read()).address).toBe(initial.address);
});

test('without settings.manage: no menu entry, access refused', async () => {
  const page = pages.outsider;
  await page.goto('/account');
  await expect(page.locator('.side__nav').getByRole('link', { name: 'Paramètres' })).toHaveCount(0);
  await page.goto('/settings');
  await expect(page.getByText('Accès refusé')).toBeVisible();
});
