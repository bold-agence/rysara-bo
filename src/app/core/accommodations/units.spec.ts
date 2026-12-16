import { agree, oneUnit, theUnit, unitCount, unitNoun, unitsLabel } from './units';

describe('units (chambre ou studio)', () => {
  it('names rooms in the feminine and studios in the masculine, with the plural', () => {
    expect(unitCount(1, 'ROOM', 'taken')).toBe('1 chambre prise');
    expect(unitCount(2, 'ROOM', 'taken')).toBe('2 chambres prises');
    expect(unitCount(1, 'STUDIO', 'taken')).toBe('1 studio pris');
    expect(unitCount(2, 'STUDIO', 'sold')).toBe('2 studios vendus');
    expect(unitCount(3, 'ROOM')).toBe('3 chambres');
    expect(unitCount(1, 'STUDIO', 'booked')).toBe('1 studio réservé');
    expect(agree('concerned', 'STUDIO', 2)).toBe('concernés');
    expect(agree('free', 'STUDIO', 2)).toBe('libres');
  });

  it('says « chambre » when the category is unknown', () => {
    expect(unitNoun(null, 2)).toBe('chambres');
    expect(unitsLabel(undefined)).toBe('Chambres');
    expect(unitsLabel('STUDIO')).toBe('Studios');
    expect(oneUnit('STUDIO', 'taken')).toBe('un studio pris');
    expect(oneUnit(null)).toBe('une chambre');
    expect(theUnit('STUDIO')).toBe('le studio');
  });
});
