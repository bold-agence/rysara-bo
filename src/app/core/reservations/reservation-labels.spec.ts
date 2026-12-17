import {
  amountLabel,
  conflictNights,
  extraPriceLabel,
  guestName,
  guestsLabel,
  mediumDate,
  nightsLabel,
  receivedLabel,
  shortDate,
  STATUS_TABS,
  statusLabel,
  stayRange,
} from './reservation-labels';

const NBSP = ' ';

describe('reservation labels', () => {
  it('names the status, « Nouvelle » only for a website request', () => {
    expect(statusLabel({ status: 'PENDING', source: 'WEBSITE' })).toBe('Nouvelle');
    expect(statusLabel({ status: 'PENDING', source: 'PHONE' })).toBe('En attente');
    expect(statusLabel({ status: 'CONFIRMED', source: 'WEBSITE' })).toBe('Confirmée');
    expect(statusLabel({ status: 'DECLINED', source: 'WEBSITE' })).toBe('Refusée');
    expect(statusLabel({ status: 'CANCELLED', source: 'BOOKING' })).toBe('Annulée');
    expect(statusLabel({ status: 'EXPIRED', source: 'WEBSITE' })).toBe('Expirée');
    expect(STATUS_TABS.map((tab) => tab.label)).toEqual([
      'Toutes',
      'À traiter',
      'Confirmées',
      'Refusées',
      'Annulées',
      'Expirées',
    ]);
    expect(STATUS_TABS.at(-1)?.status).toBe('EXPIRED');
  });

  it('writes the amounts of the API without computing anything', () => {
    expect(amountLabel(395000)).toBe(`395${NBSP}000${NBSP}FCFA`);
    expect(amountLabel(1250000)).toBe(`1${NBSP}250${NBSP}000${NBSP}FCFA`);
    expect(amountLabel(0)).toBe(`0${NBSP}FCFA`);
    expect(amountLabel(null)).toBe('Non renseigné');
    expect(amountLabel(null, 'Sur devis')).toBe('Sur devis');
  });

  it('writes the price of a service with its unit', () => {
    expect(extraPriceLabel(5000, 'PER_NIGHT')).toBe(`5${NBSP}000${NBSP}FCFA / nuit`);
    expect(extraPriceLabel(5000, 'PER_DAY')).toBe(`5${NBSP}000${NBSP}FCFA / jour`);
    expect(extraPriceLabel(20000, 'FLAT')).toBe(`20${NBSP}000${NBSP}FCFA`);
    expect(extraPriceLabel(null, 'FLAT')).toBe('Sur demande');
  });

  it('writes the dates without time zone', () => {
    expect(shortDate('2026-12-12', 2026)).toBe('12 déc.');
    expect(shortDate('2027-01-02', 2026)).toBe('2 janv. 2027');
    expect(mediumDate('2026-12-11')).toBe('ven. 11 déc. 2026');
  });

  it('writes the stay like the template', () => {
    expect(stayRange('2026-12-12', '2026-12-15', 2026)).toBe('12 → 15 déc.');
    expect(stayRange('2026-11-28', '2026-12-02', 2026)).toBe('28 nov. → 2 déc.');
    expect(stayRange('2026-12-28', '2027-01-02', 2026)).toBe('28 déc. 2026 → 2 janv. 2027');
    expect(stayRange('2027-03-01', '2027-03-04', 2026)).toBe('1 → 4 mars 2027');
  });

  it('writes the nights, guests and name', () => {
    expect(nightsLabel(1)).toBe('1 nuit');
    expect(nightsLabel(3)).toBe('3 nuits');
    expect(guestsLabel({ adults: 1, children: 0, roomCount: 1 })).toBe('1 adulte');
    expect(guestsLabel({ adults: 2, children: 1, roomCount: 2 })).toBe(
      '2 adultes, 1 enfant · 2 chambres',
    );
    expect(guestsLabel({ adults: 2, children: 3, roomCount: 1 })).toBe('2 adultes, 3 enfants');
    expect(guestName({ firstName: 'Aminata', lastName: 'Diop' })).toBe('Aminata Diop');
    expect(guestName({ firstName: null, lastName: 'Diop' })).toBe('Diop');
  });

  it('says whether the request was received or entered', () => {
    const createdAt = '2026-12-08T09:30:00.000Z';
    expect(receivedLabel({ source: 'WEBSITE', createdAt }, 2026)).toBe('reçue le 8 déc.');
    expect(receivedLabel({ source: 'PHONE', createdAt }, 2026)).toBe('saisie le 8 déc.');
  });

  it('lists each full night once, in order', () => {
    expect(
      conflictNights(
        [
          { accommodationId: 1, night: '2026-12-13', requested: 2, available: 1 },
          { accommodationId: 1, night: '2026-12-12', requested: 2, available: 0 },
          { accommodationId: 2, night: '2026-12-13', requested: 1, available: 0 },
        ],
        2026,
      ),
    ).toBe('12 déc., 13 déc.');
    expect(conflictNights([], 2026)).toBe('');
  });
});
