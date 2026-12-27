/**
 * Écran Messages comparé au template (/ry-admin, écran « Messages »), en 3 tailles : la liste et
 * un message ouvert.
 *
 * Le contenu diffère volontairement du template (barre de filtres, données de l'API, objet
 * modifiable, pas de bouton mailto) : on compare la mise en page et les styles mesurés des deux
 * côtés (messages-*-styles-*.json, référence écrite par `npm run visual:reference`).
 *
 * Écrans sans équivalent exact (historique, aperçu, suppression, lecture seule, erreurs) :
 * photographiés dans e2e/visual/__screenshots__/screens/ pour validation. L'API est simulée.
 */
import { Locator, Page, expect, test } from '@playwright/test';
import { join } from 'node:path';
import { settle } from '../support/layout';
import { mockApi } from '../support/mock-api';
import { MESSAGES_MANAGER, MESSAGES_READER, mockMessages } from '../support/mock-messages';
import { prepareTemplate } from '../support/template';
import { Source, ViewportName } from '../support/viewports';
import { tabUnderline } from '../support/tab-ink';

function project(): { source: Source; viewport: ViewportName } {
  return test.info().project.metadata as { source: Source; viewport: ViewportName };
}

const TEMPLATE_SESSION = 'rysara-admin-session';

async function openMessages(page: Page, source: Source, viewport: ViewportName) {
  if (source === 'template') {
    await prepareTemplate(page);
    await page.addInitScript((key) => sessionStorage.setItem(key, 'reception'), TEMPLATE_SESSION);
    await page.goto('/ry-admin/');
    if (viewport !== 'desktop') {
      await page.locator('div.on-dark button[aria-expanded]').first().click();
    }
    await page
      .getByRole('navigation', { name: 'Back-office' })
      .getByRole('button', { name: /^Messages/ })
      .click();
  } else {
    await mockApi(page, MESSAGES_MANAGER);
    await mockMessages(page);
    await page.goto('/messages');
  }
  await expect(page.getByRole('heading', { level: 1, name: 'Messages' })).toBeVisible();
  await settle(page);
}

function listParts(page: Page, source: Source, viewport: ViewportName) {
  if (source === 'template') {
    const card = page.locator('section[aria-label="Liste des messages"]');
    const row = card.locator('button.row').first();
    const cell = (index: number) => row.locator(':scope > span').nth(index);
    // Petit écran : cartes (point, puis une colonne : nom et date, sujet, extrait).
    const narrow = viewport !== 'desktop';
    const column = cell(1).locator(':scope > span');
    return {
      header: page.locator('main header').first(),
      label: page.locator('main header .lbl').first(),
      unread: page.locator('main header > span.lbl'),
      title: page.locator('main header h1'),
      tab: page.getByRole('tab', { selected: true }),
      otherTab: page.getByRole('tab', { selected: false }).first(),
      card,
      head: card.locator(':scope > div.lbl'),
      row,
      dot: cell(0),
      name: narrow ? column.nth(0).locator(':scope > span').first() : column.first(),
      email: column.nth(1),
      subject: narrow ? column.nth(1) : cell(2),
      excerpt: narrow ? column.nth(2) : cell(3),
      when: narrow
        ? column.nth(0).locator(':scope > span').nth(1)
        : cell(4).locator(':scope > span').first(),
    };
  }
  const card = page.locator('section.messages');
  const row = card.locator('a.message').first();
  return {
    header: page.locator('ry-page-header header'),
    label: page.locator('ry-page-header header .lbl').first(),
    unread: page.locator('ry-page-header .list-tools__note'),
    title: page.locator('ry-page-header h1'),
    tab: page.getByRole('tab', { selected: true }),
    otherTab: page.getByRole('tab', { selected: false }).first(),
    card,
    head: card.locator('.message--head'),
    row,
    dot: row.locator('.message__dot'),
    name: row.locator('.message__name'),
    email: row.locator('.message__email'),
    subject: row.locator('.message__subject'),
    excerpt: row.locator('.message__excerpt'),
    when: row.locator('.message__when'),
  };
}

function detailParts(page: Page, source: Source) {
  if (source === 'template') {
    const letter = page.locator('section[aria-label="Message"]');
    const answer = page.locator('section[aria-label="Répondre"]');
    return {
      back: page.locator('button.lnk', { hasText: '← Tous les messages' }),
      letter,
      head: letter.locator(':scope > div').first(),
      kicker: letter.locator('.lbl').first(),
      name: letter.locator('h2'),
      link: letter.locator('a').first(),
      action: letter.getByRole('button', { name: 'Marquer non lu' }),
      body: letter.locator(':scope > p'),
      answer,
      answerTitle: answer.locator('h3'),
      answerTo: answer.locator(':scope > div > span').first(),
      textarea: answer.locator('textarea'),
      send: answer.getByRole('button', { name: 'Envoyer la réponse' }),
    };
  }
  const letter = page.locator('section.letter');
  const answer = page.locator('section.answer');
  return {
    back: page.locator('.topbar a.lnk'),
    letter,
    head: letter.locator('.letter__head'),
    kicker: letter.locator('.letter__who .lbl'),
    name: letter.locator('.letter__name'),
    link: letter.locator('.letter__link').first(),
    action: letter.getByRole('button', { name: 'Marquer non lu' }),
    body: letter.locator('.letter__body'),
    answer,
    answerTitle: answer.locator('.answer__title'),
    answerTo: answer.locator('.answer__to'),
    textarea: answer.locator('#reply-body'),
    send: answer.getByRole('button', { name: 'Envoyer la réponse' }),
  };
}

const BOX = ['x', 'y', 'width', 'height'];

function measure(locator: Locator, properties: string[]): Promise<Record<string, string | number>> {
  return locator.evaluate(
    (element, { properties, box }) => {
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return Object.fromEntries(
        properties.map((name) => [
          name,
          box.includes(name)
            ? Math.round(rect[name as 'x' | 'y' | 'width' | 'height'])
            : style.getPropertyValue(name),
        ]),
      );
    },
    { properties, box: BOX },
  );
}

const TEXT = ['font-family', 'font-size', 'font-weight', 'color'];
const PADDING = ['padding-top', 'padding-right', 'padding-bottom', 'padding-left'];

test('messages list: layout and styles', async ({ page }) => {
  const { source, viewport } = project();
  await openMessages(page, source, viewport);
  const part = listParts(page, source, viewport);
  const styles: Record<string, unknown> = {
    header: await measure(part.header, ['x', 'width', 'padding-bottom', 'border-bottom']),
    label: await measure(part.label, [...TEXT, 'letter-spacing', 'text-transform']),
    unread: await measure(part.unread, [...TEXT, 'letter-spacing', 'text-transform']),
    title: await measure(part.title, [...TEXT, 'text-transform']),
    tab: {
      ...(await measure(part.tab, [...TEXT, 'letter-spacing', 'text-transform'])),
      'border-bottom': await tabUnderline(part.tab),
    },
    otherTab: await measure(part.otherTab, [...TEXT, 'border-bottom']),
    card: await measure(part.card, ['x', 'width', 'background-color', 'border-top']),
    row: await measure(part.row, [...PADDING, 'border-bottom']),
    dot: await measure(part.dot, ['width', 'height', 'background-color']),
    name: await measure(part.name, TEXT),
    subject: await measure(part.subject, [...TEXT, 'letter-spacing', 'text-transform']),
    excerpt: await measure(part.excerpt, TEXT),
  };
  if (viewport === 'desktop') {
    const rowBox = await measure(part.row, ['x']);
    const offset = async (locator: Locator) =>
      ((await measure(locator, ['x']))['x'] as number) - (rowBox['x'] as number);
    Object.assign(styles, {
      head: await measure(part.head, [...PADDING, 'border-bottom', 'column-gap', ...TEXT]),
      columns: {
        name: await offset(part.name),
        subject: await offset(part.subject),
        excerpt: await offset(part.excerpt),
        when: await offset(part.when),
      },
      email: await measure(part.email, TEXT),
      when: await measure(part.when, TEXT),
    });
  }
  expect(JSON.stringify(styles, null, 2)).toMatchSnapshot(`messages-list-styles-${viewport}.json`);
});

test('message opened: layout and styles', async ({ page }) => {
  const { source, viewport } = project();
  await openMessages(page, source, viewport);
  if (source === 'template') {
    await page.locator('section[aria-label="Liste des messages"] button.row').first().click();
  } else {
    await page.locator('a.message').first().click();
    await expect(page.locator('#reply-body')).toBeVisible();
  }
  await settle(page);
  const part = detailParts(page, source);
  const styles = {
    back: await measure(part.back, TEXT),
    letter: await measure(part.letter, ['x', 'width', 'background-color', 'border-top']),
    head: await measure(part.head, [...PADDING, 'border-bottom']),
    kicker: await measure(part.kicker, [...TEXT, 'letter-spacing', 'text-transform']),
    name: await measure(part.name, [...TEXT, 'text-transform', 'line-height']),
    link: await measure(part.link, [...TEXT, 'border-bottom']),
    action: await measure(part.action, ['height', ...PADDING, ...TEXT, 'border-top']),
    body: await measure(part.body, [...PADDING, ...TEXT, 'line-height', 'white-space']),
    answer: await measure(part.answer, ['x', 'width', ...PADDING, 'row-gap']),
    answerTitle: await measure(part.answerTitle, [...TEXT, 'text-transform']),
    answerTo: await measure(part.answerTo, TEXT),
    textarea: await measure(part.textarea, ['font-size', 'line-height', 'border-bottom']),
    send: await measure(part.send, ['height', ...TEXT, 'background-color']),
  };
  expect(JSON.stringify(styles, null, 2)).toMatchSnapshot(
    `messages-detail-styles-${viewport}.json`,
  );
});

test('messages screens without a template equivalent', async ({ page }) => {
  const { source, viewport } = project();
  test.skip(source === 'template', 'back-office only');
  const folder = join(__dirname, '__screenshots__', 'screens');
  const shoot = async (name: string, target: 'page' | 'dialog' = 'page') => {
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());
    await settle(page);
    const path = join(folder, `${name}-${viewport}.png`);
    await page.screenshot(target === 'dialog' ? { path } : { path, fullPage: true });
  };

  await mockApi(page, MESSAGES_MANAGER);
  await mockMessages(page);
  await page.goto('/messages');
  await expect(page.locator('a.message').first()).toBeVisible();
  await shoot('messages');
  await page.goto('/messages?unread=1&subject=OTHER');
  await expect(page.locator('a.message')).toHaveCount(1);
  await shoot('messages-filtered');
  await page.goto('/messages?q=zzz');
  await expect(page.getByText('Aucun message ne correspond à ces filtres.')).toBeVisible();
  await shoot('messages-empty');

  await page.goto('/messages/5');
  await expect(page.locator('.reply')).toHaveCount(1);
  await shoot('message-replied');
  await page.goto('/messages/4');
  await expect(page.locator('.reply__status')).toBeVisible();
  await shoot('message-reply-failed');
  await page.goto('/messages/3');
  await expect(page.locator('.answer__note')).toBeVisible();
  await page
    .locator('#reply-body')
    .fill('Dear Anna,\n\nYes, our driver waits for you.\n\nKind regards,\nRysara');
  await page.getByRole('button', { name: 'Envoyer la réponse' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await shoot('message-dialog-preview', 'dialog');
  await page.keyboard.press('Escape');
  await page.locator('#reply-body').fill('');
  await page.getByRole('button', { name: 'Envoyer la réponse' }).click();
  await expect(page.locator('#reply-body-error')).toBeVisible();
  await shoot('message-reply-error');

  await page.goto('/messages/1');
  await page.getByRole('button', { name: 'Supprimer' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await shoot('message-dialog-remove', 'dialog');
  await page.keyboard.press('Escape');

  await page.goto('/messages/999');
  await expect(page.getByRole('heading', { name: 'Message introuvable' })).toBeVisible();
  await shoot('message-not-found');

  await page.unrouteAll();
  await mockApi(page, MESSAGES_READER);
  await mockMessages(page);
  await page.goto('/messages/7');
  await expect(page.getByText('Lecture seule')).toBeVisible();
  await shoot('message-read-only');
});
