/**
 * Écrans Messages sur l'API de test (base rysara_verif), avec de vraies données :
 * - trois messages envoyés par le formulaire public (POST /messages, 3 par minute au plus) ;
 * - e-mail « Nouveau message » à l'hôtel : son lien ouvre le message, qui passe lu (pastille) ;
 * - liste : onglets, recherche, sujet, non lus seulement, gardés dans l'adresse ;
 * - réponse : modèle non modifié refusé sous le champ, aperçu exact, e-mail lu dans Mailpit,
 *   historique ; modèle en anglais pour un message en anglais ;
 * - historique de 3 réponses : les 2 plus anciennes repliées sur une ligne, clavier, « Tout
 *   déplier » / « Tout replier », aucune animation avec « réduire les animations » ;
 * - marquer non lu, archiver, supprimer (archivé seulement, avec confirmation) ;
 * - réponse à un message archivé : l'aperçu prévient qu'il reviendra dans la boîte de réception ;
 *   à la confirmation il y est remis, puis la réponse part (e-mail lu dans Mailpit) ;
 * - personne avec messages.read seulement : lecture seule.
 *
 * Données en @example.com.
 */
import { Browser, BrowserContext, Page } from '@playwright/test';
import { ApiSession } from '../support/api-session';
import { SUPERADMIN, loginAs, superadminPassword, uniqueEmail } from '../support/auth';
import { E2E } from '../support/env';
import { PageProblems, expect, test, watchContext } from '../support/fixtures';
import { waitForMail, waitForMatchingMail } from '../support/mailpit';
import { Account, createAccount } from '../support/team';
import { VIEWPORTS } from '../support/viewports';

test.describe.configure({ mode: 'serial' });

/** L'API ne répond qu'une fois l'e-mail remis à Mailpit, parfois lent sur une machine chargée. */
const SENT_EMAIL_TIMEOUT = 30_000;

interface Sent {
  readonly fullName: string;
  readonly email: string;
  readonly phone?: string;
  readonly subject: 'STAY' | 'EVENT' | 'RESTAURANT' | 'OTHER';
  readonly body: string;
  readonly language: 'fr' | 'en';
}

interface StoredMessage {
  readonly id: number;
  readonly email: string;
  readonly isRead: boolean;
  readonly isArchived: boolean;
  readonly repliedAt: string | null;
  readonly replies: readonly { readonly subject: string; readonly emailStatus: string }[];
}

const EVENT: Sent = {
  fullName: 'Aminata Diop',
  email: uniqueEmail('aminata.diop'),
  phone: '+221 70 000 00 00',
  subject: 'EVENT',
  body: 'Bonjour,\nNous cherchons une salle pour 40 personnes en mars.',
  language: 'fr',
};
const STAY: Sent = {
  fullName: 'Anna Keller',
  email: uniqueEmail('anna.keller'),
  subject: 'STAY',
  body: 'Hello, do you offer airport transfers late at night?',
  language: 'en',
};
const OTHER: Sent = {
  fullName: 'Moussa Sow',
  email: uniqueEmail('moussa.sow'),
  subject: 'OTHER',
  body: "Bonjour, y a-t-il un parking à l'hôtel ?",
  language: 'fr',
};

let admin: ApiSession;
let reader: Account;
const ids = {} as Record<'event' | 'stay' | 'other', number>;
const pages = {} as Record<'superadmin' | 'reader', Page>;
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

/** Comme le formulaire « Contact » du site (champ piège `website` absent). */
async function send(message: Sent): Promise<number> {
  const response = await fetch(`${E2E.apiUrl}/messages`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(message),
  });
  expect(response.status, `POST /messages: ${await response.clone().text()}`).toBe(201);
  const list = await admin.json<{ items: { id: number }[] }>(
    'GET',
    `/admin/messages?q=${encodeURIComponent(message.email)}`,
  );
  expect(list.items).toHaveLength(1);
  return list.items[0]!.id;
}

/** État lu dans la liste : ouvrir le message (GET /admin/messages/:id) le marquerait lu. */
async function isRead(message: Sent): Promise<boolean> {
  const list = await admin.json<{ items: { isRead: boolean }[] }>(
    'GET',
    `/admin/messages?q=${encodeURIComponent(message.email)}`,
  );
  return list.items[0]!.isRead;
}

function stored(id: number): Promise<StoredMessage> {
  return admin.json<StoredMessage>('GET', `/admin/messages/${id}`);
}

async function unreadBadge(): Promise<number> {
  return (await admin.json<{ unreadMessages: number }>('GET', '/admin/badges')).unreadMessages;
}

function menuCount(page: Page) {
  return page.locator('.side__nav a[href="/messages"] .count');
}

test.beforeAll(async ({ browser }, testInfo) => {
  testInfo.setTimeout(300_000);
  admin = new ApiSession(SUPERADMIN.email, superadminPassword());
  const since = new Date();
  ids.event = await send(EVENT);
  ids.stay = await send(STAY);
  ids.other = await send(OTHER);
  // L'e-mail « Nouveau message » à l'hôtel : son lien ouvre le message dans le back-office.
  const notification = await waitForMatchingMail(
    `subject:"${EVENT.fullName}"`,
    (subject) => subject.startsWith('Nouveau message') && subject.endsWith(EVENT.fullName),
    since,
  );
  expect(notification.Text).toContain(`${E2E.boUrl}/messages/${ids.event}`);

  reader = await createAccount(
    admin,
    {
      firstName: 'Fatou',
      lastName: 'Ndiaye',
      email: uniqueEmail('fatou.ndiaye'),
      permissions: ['messages.read'],
    },
    true,
  );
  pages.superadmin = await openBrowser(browser, SUPERADMIN.email, superadminPassword());
  pages.reader = await openBrowser(browser, reader.email, reader.password!);
});

test.afterAll(async () => {
  await Promise.all(contexts.map((context) => context.close()));
  expect(problems.cspViolations, 'CSP violations').toEqual([]);
  expect(problems.pageErrors, 'uncaught page errors').toEqual([]);
});

test('the e-mail link opens the message, which becomes read', async () => {
  const page = pages.superadmin;
  const before = await unreadBadge();
  await page.goto(`/messages/${ids.event}`);
  await expect(page.locator('.letter__name')).toHaveText(EVENT.fullName);
  await expect(page.locator('.letter')).toContainText('Un séminaire ou un événement · ');
  await expect(page.locator('.letter__body')).toContainText('40 personnes en mars');
  await expect(page.getByRole('link', { name: EVENT.email })).toHaveAttribute(
    'href',
    `mailto:${EVENT.email}`,
  );
  await expect(page.getByRole('link', { name: EVENT.phone! })).toHaveAttribute(
    'href',
    'tel:+221700000000',
  );
  await expect(page).toHaveTitle('Message · Back-office Rysara');
  expect(await isRead(EVENT)).toBe(true);
  await expect(menuCount(page)).toHaveText(String(before - 1));
  await expect(page.locator('main')).not.toContainText('Ouvrir dans ma messagerie');
});

test('list: folders, search, subject and unread only kept in the address', async () => {
  const page = pages.superadmin;
  await page.goto('/messages');
  await expect(page.getByRole('heading', { level: 1, name: 'Messages' })).toBeVisible();
  await expect(page.locator('ry-page-header')).toContainText(`${await unreadBadge()} non lu`);
  const event = page.locator('a.message', { hasText: EVENT.fullName });
  await expect(event).toBeVisible();
  await expect(event).not.toHaveClass(/is-unread/);
  await expect(page.locator('a.message', { hasText: STAY.fullName })).toHaveClass(/is-unread/);

  // Panneau de filtres replié par défaut, sous les onglets.
  const toggle = page.getByRole('button', { name: /^Filtres/ });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByLabel('Non lus seulement')).toBeHidden();
  await toggle.click();
  await page.getByLabel('Non lus seulement').check();
  await expect(page).toHaveURL(/\/messages\?unread=1$/);
  await expect(toggle).toHaveText(/Filtres \(1\)/);
  await expect(event).toHaveCount(0);
  await page.getByLabel('Sujet').selectOption({ label: 'Un séjour' });
  await expect(page).toHaveURL(/unread=1&subject=STAY$/);
  await page.getByLabel('Rechercher').fill(STAY.email);
  await expect(page).toHaveURL(/unread=1&subject=STAY&q=/);
  await expect(page.locator('a.message')).toHaveCount(1);
  await expect(page.locator('.chips__results')).toHaveText('1 résultat');
  // Étiquettes retirables au-dessus de la liste.
  await expect(page.getByRole('group', { name: 'Filtres actifs' }).locator('.chip')).toHaveText([
    `Recherche : « ${STAY.email} »`,
    'Sujet : Un séjour',
    'Non lus seulement',
  ]);

  // Le message ouvert depuis la liste y ramène avec les mêmes filtres.
  await page.locator('a.message').click();
  await expect(page.locator('.letter__name')).toHaveText(STAY.fullName);
  await page.getByRole('link', { name: '← Tous les messages' }).click();
  await expect(page).toHaveURL(/unread=1&subject=STAY&q=/);
  await expect(page.getByLabel('Rechercher')).toHaveValue(STAY.email);
  await page.getByRole('button', { name: 'Effacer les filtres' }).click();
  await expect(page).toHaveURL(/\/messages$/);
});

test('reply: template refused unchanged, exact preview, e-mail received', async () => {
  test.setTimeout(120_000);
  const page = pages.superadmin;
  await page.goto(`/messages/${ids.event}`);
  const body = page.getByRole('textbox', { name: 'Message' });
  await expect(body).toHaveValue(/Bonjour Aminata,/);
  await page.getByRole('button', { name: 'Envoyer la réponse' }).click();
  await expect(page.locator('#reply-body-error')).toHaveText(
    "Écrivez votre réponse avant de l'envoyer.",
  );
  await expect(page.getByRole('dialog')).toHaveCount(0);

  const template = await body.inputValue();
  const written = 'La salle Baobab est libre le 12 mars pour 40 personnes.';
  await body.fill(
    template.replace('Merci pour votre message.', `Merci pour votre message.\n\n${written}`),
  );
  await expect(page.locator('#reply-body-error')).toHaveCount(0);
  const subject = `Votre séminaire en mars · ${EVENT.fullName}`;
  await page.getByLabel('Objet').fill(subject);
  await page.getByRole('button', { name: 'Envoyer la réponse' }).click();
  const preview = page.getByRole('dialog', { name: `Envoyer la réponse à ${EVENT.fullName} ?` });
  await expect(preview).toContainText(EVENT.email);
  await expect(preview).toContainText(subject);
  await expect(preview.locator('.mail__text')).toContainText(written);

  const since = new Date();
  await preview.getByRole('button', { name: 'Envoyer la réponse' }).click();
  await expect(preview).toBeHidden({ timeout: SENT_EMAIL_TIMEOUT });
  await expect(page.locator('.toast')).toContainText(`Réponse envoyée à ${EVENT.fullName}`);
  const mail = await waitForMail(EVENT.email, subject, since);
  expect(mail.Text).toContain(written);
  expect(mail.Text).toContain('Bonjour Aminata,');

  await expect(page.locator('#answer-title')).toHaveText('Répondre à nouveau');
  await expect(page.locator('.reply')).toHaveCount(1);
  await expect(page.locator('.reply__head')).toContainText('Réponse de ');
  await expect(page.locator('.reply')).toContainText(written);
  await expect(body).toHaveValue(template);
  const message = await stored(ids.event);
  expect(message.repliedAt).not.toBeNull();
  expect(message.replies).toEqual([expect.objectContaining({ subject, emailStatus: 'SENT' })]);
  await page.goto('/messages');
  await expect(
    page.locator('a.message', { hasText: EVENT.fullName }).locator('.message__replied'),
  ).toHaveText('Répondu');
});

test('history: older replies folded on one line, keyboard, unfold all, reduced motion', async () => {
  test.setTimeout(120_000);
  const page = pages.superadmin;
  // Deux réponses de plus (3 en tout) : les 2 plus anciennes se replient, la dernière reste ouverte.
  for (const text of [
    'Le parking est gratuit pour nos clients.',
    'Nous vous attendons le 12 mars.',
  ]) {
    await admin.json('POST', `/admin/messages/${ids.event}/reply`, {
      subject: `Votre séminaire · ${EVENT.fullName}`,
      body: `Bonjour Aminata,\n\n${text}\n\nBien cordialement,`,
    });
  }
  await page.goto(`/messages/${ids.event}`);
  await expect(page.locator('.letter__body')).toContainText('salle pour 40 personnes');
  await expect(page.locator('.reply')).toHaveCount(3);
  const toggles = page.locator('button.reply__toggle');
  await expect(toggles).toHaveCount(2);
  await expect(toggles.first()).toHaveAttribute('aria-expanded', 'false');
  await expect(toggles.first()).toContainText(/^Réponse de .+ · .+ · Bonjour Aminata,/);
  // Le début du texte en texte normal ; seul « Réponse de … · date » est en majuscules espacées.
  await expect(toggles.first().locator('.reply__excerpt')).toContainText('Bonjour Aminata,');
  await expect(toggles.first().locator('.lbl')).not.toContainText('Bonjour');
  await expect(page.locator('.reply__content')).toHaveCount(1);
  await expect(page.locator('.reply__content')).toContainText('Nous vous attendons le 12 mars.');

  // Clavier : Entrée ouvre, Espace referme.
  await toggles.first().focus();
  await page.keyboard.press('Enter');
  await expect(toggles.first()).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('.reply__content')).toHaveCount(2);
  await page.keyboard.press('Space');
  await expect(toggles.first()).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('.reply__content')).toHaveCount(1);

  await page.getByRole('button', { name: 'Tout déplier' }).click();
  await expect(page.locator('.reply__content')).toHaveCount(3);
  await page.getByRole('button', { name: 'Tout replier' }).click();
  await expect(page.locator('.reply__content')).toHaveCount(1);

  // « Réduire les animations » : aucune animation à l'ouverture.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await toggles.first().click();
  await expect(page.locator('.reply__content')).toHaveCount(2);
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  await page.emulateMedia({ reducedMotion: null });
});

test('a message written in English gets the English template', async () => {
  const page = pages.superadmin;
  await page.goto(`/messages/${ids.stay}`);
  await expect(page.locator('.answer__note')).toContainText('Le client a écrit en anglais');
  await expect(page.getByLabel('Objet')).toHaveValue('Re: A stay');
  await expect(page.getByRole('textbox', { name: 'Message' })).toHaveValue(/^Dear Anna,/);
});

test('mark unread, then archive and delete with confirmation', async () => {
  const page = pages.superadmin;
  await page.goto(`/messages/${ids.stay}`);
  await page.getByRole('button', { name: 'Marquer non lu' }).click();
  await expect(page).toHaveURL(/\/messages$/);
  await expect(page.locator('.toast')).toContainText('Message marqué comme non lu');
  await expect(page.locator('a.message', { hasText: STAY.fullName })).toHaveClass(/is-unread/);
  expect(await isRead(STAY)).toBe(false);

  // Dans la boîte de réception : pas de suppression, et l'explication.
  await page.goto(`/messages/${ids.other}`);
  await expect(page.getByRole('button', { name: 'Supprimer' })).toHaveCount(0);
  await expect(page.locator('.letter__hint')).toContainText('archivez-le');
  await page.getByRole('button', { name: 'Archiver' }).click();
  await expect(page.locator('.toast')).toContainText(
    'Message archivé · à retrouver dans « Archivés »',
  );
  await expect(page.locator('a.message', { hasText: OTHER.fullName })).toHaveCount(0);
  await page.getByRole('tab', { name: /Archivés/ }).click();
  await expect(page).toHaveURL(/folder=archived/);
  await page.locator('a.message', { hasText: OTHER.fullName }).click();
  await expect(page.getByRole('link', { name: '← Messages archivés' })).toBeVisible();

  await page.getByRole('button', { name: 'Supprimer' }).click();
  const confirm = page.getByRole('dialog', { name: `Supprimer le message de ${OTHER.fullName} ?` });
  await expect(confirm).toContainText('Le message est effacé définitivement.');
  await confirm.getByRole('button', { name: 'Supprimer définitivement' }).click();
  await expect(page).toHaveURL(/\/messages\?folder=archived$/);
  await expect(page.locator('.toast')).toContainText('Message supprimé');
  const gone = await admin.request('GET', `/admin/messages/${ids.other}`);
  expect(gone.status).toBe(404);
});

test('replying to an archived message puts it back in the inbox first', async () => {
  test.setTimeout(120_000);
  const page = pages.superadmin;
  await admin.json('POST', `/admin/messages/${ids.stay}/archive`, {});
  await page.goto(`/messages/${ids.stay}`);
  await expect(page.getByRole('button', { name: 'Remettre dans la boîte' })).toBeVisible();
  // La carte « Répondre » reste affichée sur un message archivé.
  const body = page.getByRole('textbox', { name: 'Message' });
  await expect(body).toHaveValue(/^Dear Anna,/);
  const written = 'The garden room is free on those dates.';
  await body.fill(`${await body.inputValue()}\n\n${written}`);
  const subject = `Your stay · ${STAY.fullName} · archived`;
  await page.getByLabel('Objet').fill(subject);
  await page.getByRole('button', { name: 'Envoyer la réponse' }).click();
  const preview = page.getByRole('dialog', { name: `Envoyer la réponse à ${STAY.fullName} ?` });
  await expect(preview.locator('.dialog__warning')).toHaveText(
    'Ce message est archivé. En envoyant cette réponse, il reviendra dans la boîte de réception.',
  );

  const since = new Date();
  await preview.getByRole('button', { name: 'Envoyer la réponse' }).click();
  await expect(preview).toBeHidden({ timeout: SENT_EMAIL_TIMEOUT });
  await expect(page.locator('.toast')).toContainText(
    `Réponse envoyée à ${STAY.fullName} · message remis dans la boîte de réception`,
  );
  await expect(page.getByRole('button', { name: 'Archiver' })).toBeVisible();
  const message = await stored(ids.stay);
  expect(message.isArchived).toBe(false);
  expect(message.replies).toEqual([expect.objectContaining({ subject, emailStatus: 'SENT' })]);
  const mail = await waitForMail(STAY.email, subject, since);
  expect(mail.Text).toContain(written);
  await page.goto('/messages');
  await expect(page.locator('a.message', { hasText: STAY.fullName })).toBeVisible();
});

test('messages.read alone: reading only', async () => {
  const page = pages.reader;
  await page.goto('/');
  await expect(page).toHaveURL(/\/messages$/);
  await page.goto(`/messages/${ids.event}`);
  await expect(page.locator('.letter__name')).toHaveText(EVENT.fullName);
  await expect(page.locator('main')).toContainText('Lecture seule');
  await expect(page.locator('#reply-body')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Archiver' })).toBeVisible();
  await expect(page.locator('.letter__hint')).toHaveCount(0);
  // L'historique reste lisible : 3 réponses (dont 2 ajoutées par le test « history »), les deux
  // plus anciennes repliées et dépliables, la dernière ouverte.
  await expect(page.locator('.reply')).toHaveCount(3);
  await expect(page.locator('button.reply__toggle')).toHaveCount(2);
  await expect(page.locator('.reply__content')).toHaveCount(1);
});
