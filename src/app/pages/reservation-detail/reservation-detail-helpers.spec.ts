import { ExtraLine } from '../../core/reservations/reservations.model';
import { TEST_EXTRAS, testDetail } from '../../testing/reservations-fakes';
import {
  draftOf,
  extraOptions,
  extrasRequest,
  hasUneditableLine,
  parseDays,
  extraOfField,
  sameExtras,
  toggleInDraft,
} from './extras-choice';
import { reservationView } from './reservation-view';

const NBSP = ' ';

function line(overrides: Partial<ExtraLine> = {}): ExtraLine {
  return {
    code: 'BREAKFAST',
    nameFr: 'Petit-déjeuner',
    nameEn: 'Breakfast',
    billing: 'PER_NIGHT',
    unitPrice: 5000,
    quantity: 3,
    amount: 15000,
    onRequest: false,
    ...overrides,
  };
}

describe('reservation view', () => {
  it('shows a new website request', () => {
    const view = reservationView(
      testDetail({ language: 'en', message: '  ', arrivalTime: '   ' }),
      2026,
    );
    expect(view).toMatchObject({
      client: 'Aminata Diop',
      received: 'reçue le 8 déc.',
      status: 'Nouvelle',
      statusClass: 'badge badge--pending',
      phoneLink: 'tel:+221700000000',
      origin: 'SN · demande faite sur le site en anglais',
      checkIn: 'sam. 12 déc. 2026',
      nights: '3 nuits',
      arrivalTime: 'Non précisée',
      language: 'Anglais',
      message: null,
      mode: 'site-new',
      actionTitle: 'Votre réponse',
      resetLabel: 'Remettre en « nouvelle »',
      conflict: null,
      canConfirm: true,
      canDecline: true,
      canCancel: false,
      canRemove: false,
    });
  });

  it('shows the arrival time as typed, never converted', () => {
    expect(reservationView(testDetail({ arrivalTime: 'vers 14 h' }), 2026).arrivalTime).toBe(
      'vers 14 h',
    );
    expect(reservationView(testDetail({ arrivalTime: '' }), 2026).arrivalTime).toBe('Non précisée');
    expect(reservationView(testDetail({ arrivalTime: null }), 2026).arrivalTime).toBe(
      'Non précisée',
    );
  });

  it('shows a manual entry and its typed amount', () => {
    const view = reservationView(
      testDetail({
        source: 'BOOKING',
        sourceLabel: 'Booking.com',
        amount: 120000,
        amountIsManual: true,
        calculatedAmount: 135000,
      }),
      2026,
    );
    expect(view).toMatchObject({
      status: 'En attente',
      statusClass: 'badge badge--waiting',
      origin: 'Via Booking.com · saisie par la réception · SN',
      amount: `120${NBSP}000${NBSP}FCFA`,
      calculated: `D'après les tarifs : 135${NBSP}000${NBSP}FCFA`,
      amountNote: 'Saisi à la main',
      mode: 'manual-new',
      resetLabel: 'Remettre en attente',
      // Une saisie en attente se refuse aussi (motif et e-mail), comme une demande du site.
      canDecline: true,
      canCancel: true,
      canRemove: true,
    });
  });

  it('warns about the full nights of a pending request', () => {
    const view = reservationView(
      testDetail({
        availability: {
          sufficient: false,
          conflicts: [{ accommodationId: 1, night: '2026-12-13', requested: 1, available: 0 }],
        },
      }),
      2026,
    );
    expect(view.conflict).toBe(
      "Attention : il n'y a pas assez de chambres libres pour confirmer (nuits du 13 déc.).",
    );
    const studio = testDetail({
      availability: {
        sufficient: false,
        conflicts: [{ accommodationId: 2, night: '2026-12-13', requested: 1, available: 0 }],
      },
    });
    const studioView = reservationView(
      { ...studio, accommodation: { ...studio.accommodation, category: 'STUDIO' } },
      2026,
    );
    expect(studioView.conflict).toBe(
      "Attention : le studio n'est pas libre pour confirmer (nuits du 13 déc.).",
    );
  });

  it('shows the follow-up of a handled reservation', () => {
    const confirmed = reservationView(testDetail({ status: 'CONFIRMED' }), 2026);
    expect(confirmed).toMatchObject({
      mode: 'done',
      actionTitle: 'Suivi',
      doneText: 'Séjour confirmé : les dates sont bloquées dans les disponibilités.',
      canConfirm: false,
      canCancel: true,
      canReset: true,
      canUpdate: true,
    });
    const cancelled = reservationView(testDetail({ status: 'CANCELLED' }), 2026);
    expect(cancelled.doneText).toBe('Séjour annulé : les dates sont de nouveau libres.');
    expect(cancelled.canUpdate).toBe(false);
  });

  it('shows an expired request without any action', () => {
    for (const source of ['WEBSITE', 'PHONE'] as const) {
      const expired = reservationView(testDetail({ status: 'EXPIRED', source }), 2026);
      expect(expired).toMatchObject({
        mode: 'done',
        expired: true,
        status: 'Expirée',
        statusClass: 'badge badge--expired',
        doneText: 'Demande expirée : le séjour est passé sans réponse.',
        unavailable: null,
        canConfirm: false,
        canDecline: false,
        canCancel: false,
        canReset: false,
        canUpdate: false,
      });
    }
  });

  it('writes the service lines of the API', () => {
    const view = reservationView(
      testDetail({
        extras: [
          line(),
          line({
            code: 'CAR',
            nameFr: 'Voiture',
            billing: 'PER_DAY',
            unitPrice: null,
            quantity: 2,
            amount: null,
            onRequest: true,
          }),
          line({
            code: 'TRANSFER',
            nameFr: 'Transfert',
            billing: 'FLAT',
            unitPrice: 20000,
            quantity: null,
            amount: 20000,
          }),
        ],
      }),
      2026,
    );
    expect(view.extras).toEqual([
      {
        name: 'Petit-déjeuner',
        detail: `5${NBSP}000${NBSP}FCFA / nuit × 3 nuit(s)`,
        amount: `15${NBSP}000${NBSP}FCFA`,
      },
      { name: 'Voiture', detail: 'Sur demande × 2 jour(s)', amount: 'Sur demande' },
      { name: 'Transfert', detail: `20${NBSP}000${NBSP}FCFA`, amount: `20${NBSP}000${NBSP}FCFA` },
    ]);
  });
});

describe('extras choice', () => {
  it('offers the online services, then the offline ones of the reservation', () => {
    const options = extraOptions(TEST_EXTRAS, [
      line(),
      line({ code: 'SPA', nameFr: 'Spa', billing: 'FLAT', unitPrice: 30000 }),
    ]);
    expect(options.map(({ code, offline }) => [code, offline])).toEqual([
      ['BREAKFAST', false],
      ['TRANSFER', false],
      ['CAR', false],
      ['SPA', true],
    ]);
    expect(options[2]?.price).toBe('Sur demande');
    expect(options[3]?.price).toBe(`30${NBSP}000${NBSP}FCFA`);
  });

  it('refuses to edit a line without code', () => {
    expect(hasUneditableLine([line()])).toBe(false);
    expect(hasUneditableLine([line({ code: '' })])).toBe(true);
  });

  it('reads the days of a service', () => {
    expect(parseDays('')).toBeNull();
    expect(parseDays(' 3 ')).toBe(3);
    expect(parseDays('0')).toBe('invalid');
    expect(parseDays('367')).toBe('invalid');
    expect(parseDays('2.5')).toBe('invalid');
  });

  it('builds the complete list of services', () => {
    const options = extraOptions(TEST_EXTRAS, []);
    const draft = draftOf([line(), line({ code: 'CAR', billing: 'PER_DAY', quantity: 2 })]);
    expect(draft.days).toEqual({ CAR: '2' });
    expect(extrasRequest(options, draft)).toEqual({
      extras: [{ code: 'BREAKFAST' }, { code: 'CAR', days: 2 }],
    });
    expect(extrasRequest(options, { selected: new Set(['CAR']), days: { CAR: 'deux' } })).toEqual({
      invalidDays: 'CAR',
    });
    expect(extrasRequest(options, { selected: new Set(), days: {} })).toEqual({ extras: [] });
  });

  it('sees when nothing changed', () => {
    const lines = [line(), line({ code: 'CAR', billing: 'PER_DAY', quantity: 2 })];
    expect(sameExtras(lines, [{ code: 'CAR', days: 2 }, { code: 'BREAKFAST' }])).toBe(true);
    expect(sameExtras(lines, [{ code: 'CAR', days: 3 }, { code: 'BREAKFAST' }])).toBe(false);
    expect(sameExtras(lines, [{ code: 'BREAKFAST' }])).toBe(false);
  });
});

describe('extras toggling and API errors', () => {
  const car = { code: 'CAR', billing: 'PER_DAY' as const };

  it('prefills the days of a per-day service with the nights, at least 1', () => {
    const empty = { selected: new Set<string>(), days: {} };
    expect(toggleInDraft(empty, car, true, 3).days).toEqual({ CAR: '3' });
    expect(toggleInDraft(empty, car, true, 0).days).toEqual({ CAR: '1' });
    expect(toggleInDraft(empty, car, true, 400).days).toEqual({ CAR: '366' });
    const typed = { selected: new Set<string>(), days: { CAR: '2' } };
    expect(toggleInDraft(typed, car, true, 5).days).toEqual({ CAR: '2' });
    expect(toggleInDraft(empty, { code: 'TRANSFER', billing: 'FLAT' }, true, 3).days).toEqual({});
    const off = toggleInDraft(toggleInDraft(empty, car, true, 3), car, false, 3);
    expect([...off.selected]).toEqual([]);
  });

  it('finds the service of an API field error', () => {
    const sent = [{ code: 'BREAKFAST' }, { code: 'CAR', days: 2 }];
    expect(extraOfField('extras.1.days', sent)).toBe('CAR');
    expect(extraOfField('extras.0', sent)).toBe('BREAKFAST');
    expect(extraOfField('extras.4.code', sent)).toBeNull();
    expect(extraOfField('extras', sent)).toBeNull();
    expect(extraOfField('sendEmail', sent)).toBeNull();
  });
});
