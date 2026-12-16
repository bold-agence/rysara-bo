import { testGrid } from '../../testing/availability-fakes';
import { ApiError } from '../http/api-error';
import {
  coveringRange,
  datesError,
  openingRange,
  refusalText,
  requestRows,
  rowNote,
  rowState,
  savedMessage,
  squares,
  stepLabel,
  takenRow,
  withDates,
} from './sold-elsewhere';

describe('sold elsewhere (« Chambres prises par type »)', () => {
  const grid = testGrid({
    from: '2026-12-11',
    count: 5,
    cell: (id, night) => {
      if (id !== 1) return undefined;
      if (night === '2026-12-12') return { booked: 1, soldElsewhere: 1, freeRooms: 2 };
      if (night === '2026-12-13') return { maintenance: 1, freeRooms: 3 };
      if (night === '2026-12-14') return { closed: true, freeRooms: 0, booked: 1 };
      return undefined;
    },
  });
  const room = grid.accommodations[0]!;

  it('takes the busiest night of the period, with the API limits', () => {
    const row = takenRow(room, '2026-12-12', '2026-12-14');
    expect(row).toMatchObject({ taken: 2, original: 2, minimum: 1, maximum: 3, custom: false });
    expect(squares(row)).toEqual(['taken', 'taken', 'free', 'blocked']);
    expect(rowState(row)).toBe('1 libre');
    expect(rowNote(row)).toBe('1 réservée ici, déjà comptée');
    // Nuit fermée : on ne monte pas au-delà de ce qui est déjà pris.
    expect(takenRow(room, '2026-12-14', '2026-12-15')).toMatchObject({ taken: 1, maximum: 1 });
    expect(rowState(takenRow(room, '2026-12-15', '2026-12-16'))).toBe('Aucune prise · 4 libres');
  });

  it('keeps a requested number when the dates change, within the new limits', () => {
    const row = { ...takenRow(room, '2026-12-15', '2026-12-16'), taken: 4 };
    const moved = withDates(row, room, '2026-12-13', '2026-12-14');
    expect(moved).toMatchObject({ taken: 3, maximum: 3, custom: true });
    const untouched = withDates(
      takenRow(room, '2026-12-15', '2026-12-16'),
      room,
      '2026-12-12',
      '2026-12-13',
    );
    expect(untouched.taken).toBe(2);
  });

  it('checks the dates of changed rows only', () => {
    const row = takenRow(room, '2026-12-12', '2026-12-13');
    expect(datesError([row], '2026-12-11')).toBeNull();
    expect(datesError([{ ...row, taken: 3 }], '2026-12-13')).toBe(
      "Les dates ne peuvent pas commencer avant aujourd'hui.",
    );
    expect(datesError([{ ...row, taken: 3, to: '2026-12-12' }], '2026-12-11')).toBe(
      'Vérifiez les dates de Chambre Jardin.',
    );
  });

  it('builds the request and the confirmation', () => {
    const rows = [
      { ...takenRow(room, '2026-12-12', '2026-12-15'), taken: 3 },
      takenRow(grid.accommodations[1]!, '2026-12-12', '2026-12-13'),
    ];
    expect(requestRows(rows)).toEqual([
      { accommodationId: 1, from: '2026-12-12', to: '2026-12-15', taken: 3 },
    ]);
    expect(savedMessage(rows)).toBe('Chambre Jardin : 3 chambres prises, 3 nuits');
    expect(savedMessage([{ ...rows[0]!, taken: 4 }])).toBe('Chambre Jardin : complet, 3 nuits');
    // Studio : accord au masculin.
    const studio = takenRow(grid.accommodations[1]!, '2026-12-12', '2026-12-13');
    expect(savedMessage([{ ...studio, original: 1, taken: 0 }])).toBe(
      'Studio Baobab : aucun studio pris, 1 nuit',
    );
    expect(savedMessage([{ ...studio, taken: 1 }])).toBe('Studio Baobab : complet, 1 nuit');
    expect(stepLabel(studio, 1)).toBe('Un studio pris de plus : Studio Baobab');
    expect(stepLabel(rows[0]!, -1)).toBe('Une chambre prise de moins : Chambre Jardin');
    expect(rowNote({ ...studio, minimum: 1 })).toBe('1 réservé ici, déjà compté');
  });

  it('names the accommodations and nights of a refusal', () => {
    const rows = [takenRow(room, '2026-12-12', '2026-12-13')];
    const error = new ApiError(409, 'NOT_ENOUGH_ROOMS', {}, [
      { accommodationId: 1, night: '2026-12-13', requested: 4, maximum: 3 },
    ]);
    const year = new Date().getUTCFullYear();
    const night = year === 2026 ? '13 déc.' : '13 déc. 2026';
    expect(refusalText(error, rows)).toBe(
      `Il n'y a pas assez de chambres libres sur ces dates. Chambre Jardin : ${night}.`,
    );
  });

  it('covers every period within 92 nights and opens on today or later', () => {
    expect(
      coveringRange([
        { from: '2026-12-12', to: '2026-12-14' },
        { from: '2026-12-11', to: '2026-12-13' },
      ]),
    ).toEqual({ from: '2026-12-11', to: '2026-12-14' });
    expect(
      coveringRange([
        { from: '2026-12-12', to: '2026-12-14' },
        { from: '2027-06-01', to: '2027-06-02' },
      ]),
    ).toBeNull();
    expect(openingRange('2026-12-01', '2026-12-02', '2026-12-11')).toEqual({
      from: '2026-12-11',
      to: '2026-12-12',
    });
  });
});
