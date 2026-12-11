import { TEST_ACCOMMODATIONS, testDetail } from '../../testing/reservations-fakes';
import {
  ReservationFormValue,
  blockRequest,
  createRequest,
  formErrors,
  formFieldOf,
  formValueOf,
  hasChanges,
  nextDay,
  parseAmount,
  quoteRequestOf,
  reservationForm,
  todayInDakar,
  updateRequest,
} from './reservation-form';

function filled(change: Partial<ReservationFormValue> = {}): ReservationFormValue {
  const form = reservationForm();
  form.patchValue({
    accommodationId: 1,
    checkIn: '2026-12-12',
    checkOut: '2026-12-15',
    lastName: 'Diop',
    firstName: 'Aminata',
    email: 'aminata.diop@example.com',
    ...change,
  });
  return form.getRawValue();
}

describe('reservation form', () => {
  it('reads a typed amount', () => {
    expect(parseAmount('')).toBeNull();
    expect(parseAmount('  ')).toBeNull();
    expect(parseAmount('395000')).toBe(395000);
    expect(parseAmount('395 000')).toBe(395000);
    expect(parseAmount('395 000 FCFA')).toBe(395000);
    expect(parseAmount('395.000')).toBe(395000);
    expect(parseAmount('-5')).toBeNaN();
    expect(parseAmount('12,5')).toBeNaN();
    expect(parseAmount('beaucoup')).toBeNaN();
  });

  it('accepts a complete entry', () => {
    expect(formErrors(filled())).toEqual({});
  });

  it('explains each mistake in French', () => {
    const errors = formErrors(
      filled({
        accommodationId: null,
        checkOut: '2026-12-12',
        adults: 0,
        roomCount: 21,
        source: 'OTHER',
        lastName: ' ',
        email: 'pas-une-adresse',
        phone: 'abc',
        amount: '12,5',
      }),
    );
    expect(errors).toEqual({
      accommodationId: "Choisissez l'hébergement.",
      checkOut: "La date de départ doit suivre l'arrivée.",
      adults: 'Au moins 1 adulte.',
      roomCount: 'Entre 1 et 20 chambres.',
      otherSource: 'Précisez la provenance.',
      lastName: 'Indiquez le nom du client.',
      email: 'Adresse e-mail invalide.',
      phone: 'Numéro de téléphone invalide.',
      amount: 'Indiquez un montant en chiffres, ou laissez vide.',
    });
  });

  it('only checks the block fields for an unavailability', () => {
    const errors = formErrors(
      filled({
        kind: 'block',
        lastName: '',
        checkOut: '2026-12-10',
        internalNote: 'x'.repeat(256),
      }),
    );
    expect(errors).toEqual({
      checkOut: 'La réouverture doit suivre la 1re nuit.',
      internalNote: '255 caractères au plus.',
    });
  });

  it('maps the fields of the API errors', () => {
    expect(formFieldOf('guest.email')).toBe('email');
    expect(formFieldOf('from')).toBe('checkIn');
    expect(formFieldOf('quantity')).toBe('roomCount');
    expect(formFieldOf('accommodationIds')).toBe('accommodationId');
    expect(formFieldOf('unknown')).toBeNull();
  });

  it('lets the API compute the amount when it is left empty', () => {
    const request = createRequest(filled({ phone: ' ', arrivalTime: ' vers 18 h ' }));
    expect(request).toEqual({
      accommodationId: 1,
      checkIn: '2026-12-12',
      checkOut: '2026-12-15',
      roomCount: 1,
      adults: 2,
      children: 0,
      guest: {
        lastName: 'Diop',
        firstName: 'Aminata',
        email: 'aminata.diop@example.com',
        phone: null,
        country: null,
      },
      source: 'BOOKING',
      otherSource: null,
      status: 'CONFIRMED',
      language: 'fr',
      arrivalTime: 'vers 18 h',
      internalNote: null,
    });
    expect('amount' in request).toBe(false);
    expect(createRequest(filled({ amount: '200 000' })).amount).toBe(200000);
    expect(createRequest(filled({ source: 'OTHER', otherSource: ' Agence ' })).otherSource).toBe(
      'Agence',
    );
  });

  describe('changes of a reservation', () => {
    const manual = testDetail({ source: 'PHONE', sourceLabel: 'Téléphone', status: 'CONFIRMED' });

    function edited(
      reservation = manual,
      change: Partial<ReservationFormValue> = {},
    ): ReservationFormValue {
      const form = reservationForm();
      form.patchValue({ ...formValueOf(reservation), ...change });
      return form.getRawValue();
    }

    it('sends nothing when nothing changed', () => {
      const request = updateRequest(manual, edited());
      expect(request).toEqual({});
      expect(hasChanges(request)).toBe(false);
    });

    it('sends only the changed fields', () => {
      const request = updateRequest(
        manual,
        edited(manual, { checkOut: '2026-12-16', phone: '', firstName: 'Awa', source: 'EMAIL' }),
      );
      expect(request).toEqual({
        checkOut: '2026-12-16',
        guest: { firstName: 'Awa', phone: null },
        source: 'EMAIL',
      });
      expect(hasChanges(request)).toBe(true);
    });

    it('never changes the source of a website request', () => {
      const site = testDetail({ status: 'CONFIRMED' });
      expect(updateRequest(site, edited(site, { source: 'PHONE' }))).toEqual({});
    });

    it('keeps the typed amount first, and goes back to the API amount when emptied', () => {
      expect(updateRequest(manual, edited(manual, { amount: '100000' }))).toEqual({
        amount: 100000,
      });
      const typed = testDetail({ source: 'PHONE', amount: 100000, amountIsManual: true });
      expect(formValueOf(typed).amount).toBe('100000');
      expect(updateRequest(typed, edited(typed))).toEqual({});
      expect(updateRequest(typed, edited(typed, { amount: '' }))).toEqual({
        amountMode: 'CALCULATED',
      });
    });

    it('asks for the updated confirmation only for a confirmed reservation', () => {
      const request = updateRequest(manual, edited(manual, { adults: 3, sendEmail: true }));
      expect(request).toEqual({ adults: 3, sendEmail: true });
      expect(hasChanges(updateRequest(manual, edited(manual, { sendEmail: true })))).toBe(false);
      const pending = testDetail({ source: 'PHONE' });
      expect(updateRequest(pending, edited(pending, { adults: 3, sendEmail: true }))).toEqual({
        adults: 3,
      });
    });
  });

  it('builds the unavailability', () => {
    expect(
      blockRequest(filled({ kind: 'block', roomCount: 2, reason: 'UPKEEP', internalNote: ' ' })),
    ).toEqual({
      accommodationId: 1,
      from: '2026-12-12',
      to: '2026-12-15',
      quantity: 2,
      reason: 'UPKEEP',
      note: null,
    });
  });

  it('asks a quote only when the estimate can be shown', () => {
    const [online, , offline] = TEST_ACCOMMODATIONS;
    expect(quoteRequestOf(filled(), online, ['BREAKFAST'])).toEqual({
      accommodation: 'chambre-jardin',
      checkIn: '2026-12-12',
      checkOut: '2026-12-15',
      roomCount: 1,
      adults: 2,
      children: 0,
      extras: ['BREAKFAST'],
    });
    expect(quoteRequestOf(filled(), offline, [])).toBeNull();
    expect(quoteRequestOf(filled(), undefined, [])).toBeNull();
    expect(quoteRequestOf(filled({ amount: '5000' }), online, [])).toBeNull();
    expect(quoteRequestOf(filled({ checkOut: '2026-12-12' }), online, [])).toBeNull();
    expect(quoteRequestOf(filled({ adults: 0 }), online, [])).toBeNull();
    expect(quoteRequestOf(filled({ kind: 'block' }), online, [])).toBeNull();
  });

  it('proposes today and tomorrow', () => {
    expect(todayInDakar(new Date('2026-12-10T23:30:00Z'))).toBe('2026-12-10');
    expect(nextDay('2026-12-31')).toBe('2027-01-01');
    expect(nextDay('2028-02-28')).toBe('2028-02-29');
  });
});
