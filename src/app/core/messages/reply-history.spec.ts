import { MessageReply } from './messages.model';
import { REPLY_EXCERPT_LENGTH, excerpt, replyItems } from './reply-history';

function reply(id: number, overrides: Partial<MessageReply> = {}): MessageReply {
  return {
    id,
    recipient: 'aminata.diop@example.com',
    subject: 'Votre séminaire',
    body: `Réponse ${id}`,
    emailStatus: 'SENT',
    sentAt: '2026-12-10T12:00:00.000Z',
    sentBy: { id: 2, firstName: 'Awa', lastName: 'Ndiaye' },
    ...overrides,
  };
}

describe('reply history', () => {
  it('keeps the start of a text on one line, cut at a word', () => {
    expect(excerpt('  Bonjour,\n\nOui,   la salle est libre. ')).toBe(
      'Bonjour, Oui, la salle est libre.',
    );
    const long = 'mot '.repeat(40);
    const cut = excerpt(long);
    expect(cut.endsWith('mot…')).toBe(true);
    expect(cut.length).toBeLessThanOrEqual(REPLY_EXCERPT_LENGTH + 1);
    expect(excerpt('x'.repeat(100))).toBe(`${'x'.repeat(REPLY_EXCERPT_LENGTH)}…`);
  });

  it('folds nothing below 2 replies', () => {
    expect(replyItems([reply(1)]).map(({ collapsible }) => collapsible)).toEqual([false]);
    expect(replyItems([])).toEqual([]);
  });

  it('folds the older replies from 2 on, never the last one nor a failed one', () => {
    const items = replyItems([
      reply(1, { body: 'Bonjour,\nla salle est libre.' }),
      reply(2, { emailStatus: 'FAILED' }),
      reply(3, { emailStatus: 'PENDING', sentBy: null }),
      reply(4),
    ]);
    expect(items.map(({ collapsible }) => collapsible)).toEqual([true, false, true, false]);
    expect(items[0]?.heading).toMatch(/^Réponse de Awa Ndiaye · 10 déc\. 2026 à \d+ h 00$/);
    expect(items[0]?.excerpt).toBe('Bonjour, la salle est libre.');
    expect(items[1]?.status).toBe("Échec d'envoi");
    expect(items[2]?.heading).toContain('Réponse de Compte supprimé');
    expect(items[2]?.status).toBe('Envoi non confirmé');
  });
});
