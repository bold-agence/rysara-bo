import { ApiError } from '../http/api-error';
import {
  EMPTY_FILTERS,
  filtersFromParams,
  filterChips,
  filtersToParams,
  filtersToQuery,
  hasFilters,
  resultsLabel,
  withFilter,
  withoutFilter,
} from './message-filters';
import {
  authorName,
  backLabel,
  fullDateTime,
  phoneHref,
  receivedLabel,
  replyStatusLabel,
  unreadLabel,
} from './message-labels';
import {
  WRITE_REPLY,
  checkReply,
  isUnchangedTemplate,
  replyErrorsOf,
  replyFieldMessage,
} from './reply-rules';

/** Date à l'heure de l'ordinateur (comme l'affichage). */
const local = (y: number, m: number, d: number, h = 0, min = 0) =>
  new Date(y, m - 1, d, h, min).toISOString();

describe('message labels', () => {
  it('counts unread messages like the template', () => {
    expect(unreadLabel(0)).toBe('Tout est lu');
    expect(unreadLabel(1)).toBe('1 non lu');
    expect(unreadLabel(3)).toBe('3 non lus');
  });

  it('says when a message arrived: today, yesterday, then the date', () => {
    const now = new Date(2026, 11, 10, 15, 0);
    expect(receivedLabel(local(2026, 12, 10, 10, 42), now)).toBe("aujourd'hui, 10 h 42");
    expect(receivedLabel(local(2026, 12, 9, 18, 5), now)).toBe('hier, 18 h 05');
    expect(receivedLabel(local(2026, 11, 6, 9, 0), now)).toBe('le 6 nov.');
    expect(receivedLabel(local(2025, 11, 6, 9, 0), now)).toBe('le 6 nov. 2025');
    // Hier au passage d'un mois.
    expect(receivedLabel(local(2026, 11, 30, 23, 59), new Date(2026, 11, 1, 8))).toBe(
      'hier, 23 h 59',
    );
  });

  it('names replies, their author and their status', () => {
    expect(fullDateTime(local(2026, 11, 6, 14, 5))).toBe('6 nov. 2026 à 14 h 05');
    expect(authorName({ id: 1, firstName: 'Awa', lastName: 'Ndiaye' })).toBe('Awa Ndiaye');
    expect(authorName(null)).toBe('Compte supprimé');
    expect(replyStatusLabel('SENT')).toBeNull();
    expect(replyStatusLabel('FAILED')).toBe("Échec d'envoi");
    expect(replyStatusLabel('PENDING')).toBe('Envoi non confirmé');
    expect(phoneHref('+221 70 000 00 00')).toBe('tel:+221700000000');
    expect(backLabel(true)).toBe('Messages archivés');
    expect(backLabel(false)).toBe('Tous les messages');
  });
});

describe('message filters', () => {
  it('reads the address and ignores wrong values', () => {
    expect(
      filtersFromParams({
        folder: 'archived',
        unread: '1',
        subject: 'STAY',
        q: ' diop ',
        page: '2',
      }),
    ).toEqual({ archived: true, unreadOnly: true, subject: 'STAY', q: 'diop', page: 2 });
    expect(
      filtersFromParams({ folder: 'trash', unread: 'yes', subject: 'SPAM', page: '-1' }),
    ).toEqual(EMPTY_FILTERS);
    expect(filtersFromParams({ q: 'x'.repeat(150) }).q).toHaveLength(100);
  });

  it('writes back only what is set, and asks the API for the folder', () => {
    const filters = withFilter({ ...EMPTY_FILTERS, page: 3 }, { archived: true, q: 'ba' });
    expect(filters.page).toBe(1);
    expect(filtersToParams(filters)).toEqual({ folder: 'archived', q: 'ba' });
    expect(filtersToParams(EMPTY_FILTERS)).toEqual({});
    expect(filtersToQuery({ ...EMPTY_FILTERS, unreadOnly: true, page: 2 })).toEqual({
      folder: 'INBOX',
      unread: true,
      subject: undefined,
      q: undefined,
      page: 2,
      perPage: 25,
    });
  });

  it('tells filtered results from the whole folder', () => {
    expect(hasFilters(EMPTY_FILTERS)).toBe(false);
    expect(hasFilters({ ...EMPTY_FILTERS, archived: true })).toBe(false);
    expect(hasFilters({ ...EMPTY_FILTERS, subject: 'OTHER' })).toBe(true);
    expect(resultsLabel(0)).toBe('Aucun résultat');
    expect(resultsLabel(1)).toBe('1 résultat');
    expect(resultsLabel(4)).toBe('4 résultats');
  });

  it('names the active filters, and removes them one by one', () => {
    const filters = {
      ...EMPTY_FILTERS,
      archived: true,
      q: 'diop',
      subject: 'STAY' as const,
      unreadOnly: true,
      page: 2,
    };
    expect(filterChips(filters).map(({ key }) => key)).toEqual(['q', 'subject', 'unread']);
    expect(filterChips(filters)[2]?.label).toBe('Non lus seulement');
    expect(filterChips(EMPTY_FILTERS)).toEqual([]);
    expect(withoutFilter(filters, 'unread')).toEqual({ ...filters, unreadOnly: false, page: 1 });
    expect(withoutFilter(filters, 'subject')).toMatchObject({ subject: null, archived: true });
  });
});

describe('reply rules', () => {
  const template = 'Bonjour Aminata,\n\n\n\nBien cordialement,';

  it('refuses the unchanged template like the API (line ends and trailing spaces ignored)', () => {
    expect(
      isUnchangedTemplate('Bonjour Aminata,  \r\n\r\n\r\n\r\nBien cordialement,\n', template),
    ).toBe(true);
    expect(checkReply({ subject: 'Re : Un séjour', body: template }, template)).toEqual({
      body: WRITE_REPLY,
    });
    expect(
      checkReply(
        { subject: 'Re : Un séjour', body: template.replace('\n\n', '\nOui.\n') },
        template,
      ),
    ).toEqual({});
  });

  it('checks the subject and the lengths', () => {
    expect(checkReply({ subject: ' ', body: 'Oui.' }, null).subject).toBe(
      "Indiquez l'objet de l'e-mail.",
    );
    expect(checkReply({ subject: 'a\nb', body: 'Oui.' }, null).subject).toContain(
      'une seule ligne',
    );
    expect(checkReply({ subject: 'x'.repeat(201), body: 'Oui.' }, null).subject).toContain('200');
    expect(checkReply({ subject: 'Re', body: 'x'.repeat(10_001) }, null).body).toContain('10 000');
    expect(checkReply({ subject: 'Re', body: '   ' }, null).body).toBe(WRITE_REPLY);
  });

  it('puts each API refusal under its field', () => {
    expect(replyFieldMessage('body', 'TEMPLATE_UNCHANGED')).toBe(WRITE_REPLY);
    expect(replyFieldMessage('subject', 'INVALID_VALUE')).toContain('une seule ligne');
    expect(replyFieldMessage('subject', 'REQUIRED')).toBe('Ce champ est obligatoire.');
    const error = new ApiError(400, 'VALIDATION_FAILED', {
      body: 'TEMPLATE_UNCHANGED',
      other: 'INVALID_VALUE',
    });
    expect(replyErrorsOf(error)).toEqual({ body: WRITE_REPLY });
  });
});
