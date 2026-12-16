import { TEST_TODAY, testGrid } from '../../testing/availability-fakes';
import {
  addDays,
  arrowRange,
  gridRangeLabel,
  isIsoDate,
  longDay,
  monthOf,
  nightsBetween,
  periodLabel,
} from './availability-dates';
import {
  dayHeaders,
  gridRows,
  itemCountLabel,
  mergeRows,
  monthItems,
  nightDetail,
  rateText,
  soldMessage,
  statusMessage,
  stockLabel,
} from './availability-view';
import { BlockEntry, ReservationEntry } from './availability.model';

const EDIT = { edit: true, createReservation: true, seeReservations: true };
const READ = { edit: false, createReservation: false, seeReservations: false };

function reservation(overrides: Partial<ReservationEntry> = {}): ReservationEntry {
  return {
    kind: 'RESERVATION',
    status: 'CONFIRMED',
    reference: 'RY-0001',
    guestName: 'Aminata Diop',
    rooms: 1,
    checkIn: '2026-12-12',
    checkOut: '2026-12-15',
    ...overrides,
  };
}

function block(overrides: Partial<BlockEntry> = {}): BlockEntry {
  return {
    kind: 'BLOCK',
    type: 'MAINTENANCE',
    quantity: 1,
    source: null,
    otherSource: null,
    reason: 'WORKS',
    note: null,
    batchId: 'batch-1',
    from: '2026-12-12',
    to: '2026-12-14',
    ...overrides,
  };
}

describe('availability dates', () => {
  it('computes and labels dates like the template', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(nightsBetween('2026-12-28', '2027-01-02')).toBe(5);
    expect(isIsoDate('2026-02-30')).toBe(false);
    expect(isIsoDate('2026-12-11')).toBe(true);
    expect(gridRangeLabel('2026-12-11')).toBe('11 déc. 2026 – 9 janv. 2027');
    expect(longDay('2026-12-11')).toBe('vendredi 11 décembre 2026');
    expect(monthOf('2026-12-11')).toEqual({
      from: '2026-12-01',
      to: '2027-01-01',
      label: 'décembre 2026',
    });
    expect(arrowRange('2026-12-12', '2026-12-15')).toBe('12 → 15 déc.');
    expect(arrowRange('2026-11-28', '2026-12-02')).toBe('28 nov. → 2 déc.');
    expect(periodLabel('2026-12-12', '2026-12-13')).toBe('du 12 déc. au 13 déc. · 1 nuit');
  });

  it('builds the day headers (month on the first column and on the 1st)', () => {
    const days = dayHeaders(['2026-12-10', '2026-12-11', '2026-12-12', '2027-01-01'], TEST_TODAY);
    expect(days.map((day) => day.month)).toEqual(['déc', '', '', 'janv']);
    expect(days.map((day) => day.weekday)).toEqual(['jeu', 'ven', 'sam', 'ven']);
    expect(days[0]?.isPast).toBe(true);
    expect(days[1]?.isToday).toBe(true);
    expect(days[2]?.isWeekend).toBe(true);
  });
});

describe('gridRows', () => {
  it('shows status runs, rooms to sell, reservations and nightly prices', () => {
    const grid = testGrid({
      from: '2026-12-10',
      count: 4,
      cell: (id, night) =>
        id === 1 && night === '2026-12-12'
          ? { freeRooms: 1, booked: 2, soldElsewhere: 1 }
          : id === 1 && night >= '2026-12-12'
            ? { closed: true, freeRooms: 0 }
            : undefined,
    });
    const [room, studio] = gridRows(grid, EDIT);
    expect(room?.sub).toBe('4 chambres');
    expect(room?.priceLabel).toBe('Prix · nuit');
    expect(room?.cells[0]?.price).toBe('132 500');
    expect(room?.cells.map((cell) => cell.statusText)).toEqual(['Réservable', '', '', 'Fermé']);
    expect(room?.cells[0]?.canToggle).toBe(false);
    expect(room?.cells[1]?.canSell).toBe(true);
    expect(room?.cells[1]?.freeTitle).toBe(
      'Chambre Jardin · nuit du ven. 11 déc. 2026 · 4 à vendre sur 4 · cliquer : 1 chambre vendue ailleurs',
    );
    expect(room?.cells[2]).toMatchObject({ free: 1, canUndo: true });
    expect(room?.cells[2]?.pill).toEqual({
      kind: 'booked',
      text: '3',
      title: '3 chambres réservées · voir le détail',
      label: 'Chambre Jardin · nuit du sam. 12 déc. 2026 · 3 chambres réservées · voir le détail',
    });
    expect(room?.cells[3]).toMatchObject({
      free: 0,
      canSell: false,
      statusTitle: expect.stringContaining('cliquer pour rouvrir'),
    });
    expect(studio?.sub).toBe('Appartement');
    expect(studio?.priceLabel).toBeNull();
  });

  it('keeps every action off without availability.edit', () => {
    const grid = testGrid({ count: 2, cell: () => ({ soldElsewhere: 1, freeRooms: 3 }) });
    const cells = gridRows(grid, READ)[0]?.cells ?? [];
    expect(cells.every((cell) => !cell.canSell && !cell.canUndo && !cell.canToggle)).toBe(true);
    expect(cells[0]?.statusTitle).toBe('Chambre Jardin · nuit du ven. 11 déc. 2026 · réservable');
  });

  it('marks pending-only and maintenance-only nights', () => {
    const grid = testGrid({
      count: 2,
      cell: (id, night) =>
        id !== 1
          ? undefined
          : night === TEST_TODAY
            ? { pending: 2 }
            : { maintenance: 1, freeRooms: 3 },
    });
    const cells = gridRows(grid, EDIT)[0]?.cells ?? [];
    expect(cells[0]?.pill).toMatchObject({ kind: 'wait', text: '2' });
    expect(cells[1]?.pill).toMatchObject({ kind: 'block', text: '1' });
  });

  it('merges the nights recalculated by the API', () => {
    const grid = testGrid({ count: 3 });
    const changed = testGrid({ count: 1, cell: () => ({ freeRooms: 3, soldElsewhere: 1 }) });
    const merged = mergeRows(grid, changed.accommodations.slice(0, 1));
    expect(merged.accommodations[0]?.nights.map((cell) => cell.freeRooms)).toEqual([3, 4, 4]);
    expect(merged.accommodations[1]).toBe(grid.accommodations[1]);
  });
});

describe('nightDetail', () => {
  it('summarises a night like the template, with links and actions', () => {
    const grid = testGrid({
      count: 3,
      cell: (id, night) =>
        id === 1 && night === '2026-12-12'
          ? {
              freeRooms: 1,
              booked: 1,
              soldElsewhere: 1,
              maintenance: 1,
              pending: 1,
              entries: [
                reservation(),
                reservation({ status: 'PENDING', reference: 'RY-0002', guestName: 'Moussa Ba' }),
                block({ type: 'SOLD_ELSEWHERE', source: 'BOOKING', reason: null, batchId: 'b2' }),
                block({ note: 'Peinture' }),
              ],
            }
          : undefined,
    });
    const room = grid.accommodations[0]!;
    const detail = nightDetail(room, room.nights[1]!, grid, EDIT);
    expect(detail.kicker).toBe('Nuit du samedi 12 décembre 2026');
    expect(detail.title).toBe('Chambre Jardin');
    expect(detail.summary).toBe('1 chambre libre sur 4 · 2 réservées, 1 indisponible');
    expect(detail.slots).toEqual(['taken', 'taken', 'blocked', 'free']);
    expect(detail.waitNote).toBe('1 demande en attente ne bloque pas encore de chambre.');
    expect(detail.items.map((item) => [item.label, item.sub])).toEqual([
      ['Aminata Diop', 'RY-0001 · 1 chambre · 12 → 15 déc.'],
      ['Moussa Ba · en attente', 'RY-0002 · 1 chambre · 12 → 15 déc.'],
      ['Réservé · Booking.com · 1 chambre', '12 → 14 déc.'],
      ['Indisponible · Travaux · 1 chambre', '12 → 14 déc. · Peinture'],
    ]);
    expect(detail.items.map((item) => item.open)).toEqual([
      { kind: 'reservation', reference: 'RY-0001' },
      { kind: 'reservation', reference: 'RY-0002' },
      { kind: 'soldElsewhere', from: '2026-12-12', to: '2026-12-14' },
      { kind: 'batch', batchId: 'batch-1' },
    ]);
    expect(detail).toMatchObject({ full: false, canTune: true, canBlock: true, canCreate: true });
  });

  it('reads full, blocked and past nights', () => {
    const grid = testGrid({
      from: '2026-12-10',
      count: 3,
      cell: (id, night) =>
        id !== 1
          ? undefined
          : night === '2026-12-10'
            ? { freeRooms: 0, booked: 4 }
            : night === '2026-12-11'
              ? { freeRooms: 0, closed: true }
              : { freeRooms: 0, booked: 2, maintenance: 2 },
    });
    const room = grid.accommodations[0]!;
    const past = nightDetail(room, room.nights[0]!, grid, READ);
    expect(past.summary).toBe('Complet : les 4 chambres sont prises');
    expect(past.isPast).toBe(true);
    expect(past.kicker).toContain('· passée');
    expect(past.emptyText).toBe(
      "Les réservations ne s'affichent qu'avec une permission sur les réservations.",
    );
    expect(past).toMatchObject({ full: true, canTune: false, canBlock: false, canCreate: false });
    expect(nightDetail(room, room.nights[1]!, grid, EDIT).summary).toBe(
      'Indisponible : les 4 chambres sont bloquées',
    );
    expect(nightDetail(room, room.nights[2]!, grid, EDIT).summary).toBe(
      'Complet : 2 réservées, 2 indisponibles',
    );
  });

  it('does not offer to edit a closure or a finished batch', () => {
    const grid = testGrid({
      from: '2026-12-09',
      count: 1,
      cell: (id) =>
        id === 1
          ? {
              entries: [
                block({ type: 'CLOSED', from: '2026-12-09', to: '2026-12-10' }),
                block({ from: '2026-12-08', to: '2026-12-10' }),
              ],
            }
          : undefined,
    });
    const room = grid.accommodations[0]!;
    const detail = nightDetail(room, room.nights[0]!, grid, EDIT);
    expect(detail.items.map((item) => item.open)).toEqual([null, null]);
    expect(detail.items[0]?.label).toBe('Fermé à la vente');
  });
});

describe('rooms or studios', () => {
  it('speaks of a studio, not a room, for a studio', () => {
    const grid = testGrid({
      count: 2,
      cell: (id, night) =>
        id === 2 && night === TEST_TODAY
          ? { freeRooms: 0, soldElsewhere: 1, pending: 1, overbooked: true }
          : undefined,
    });
    const [, studioRow] = gridRows(grid, EDIT);
    expect(studioRow?.cells[0]?.pill?.title).toBe(
      '1 studio réservé · 1 en attente · voir le détail',
    );
    expect(studioRow?.cells[1]?.freeTitle).toContain('cliquer : 1 studio vendu ailleurs');
    expect(studioRow?.cells[0]?.undoTitle).toContain('Remettre un studio en vente');
    const studio = grid.accommodations[1]!;
    const busy = nightDetail(studio, studio.nights[0]!, grid, EDIT);
    expect(busy.waitNote).toBe('1 demande en attente ne bloque pas encore de studio.');
    expect(busy.overbookedNote).toBe(
      'Plus de studios pris que le stock : vérifiez les réservations de cette nuit.',
    );
    const quiet = nightDetail(studio, studio.nights[1]!, grid, EDIT);
    expect(quiet.summary).toBe('1 studio libre sur 1');
    expect(quiet.emptyText).toBe('Aucune réservation cette nuit : le studio est libre.');
  });
});

describe('monthItems', () => {
  it('lists each reservation and batch once, by first night', () => {
    const grid = testGrid({
      from: '2026-12-01',
      count: 31,
      cell: (id, night) => {
        if (id === 1 && night >= '2026-12-12' && night < '2026-12-15') {
          return { entries: [reservation()] };
        }
        if (id === 2 && night >= '2026-12-05' && night < '2026-12-07') {
          return {
            entries: [
              block({
                type: 'SOLD_ELSEWHERE',
                source: 'OTHER',
                otherSource: 'Agence Teranga',
                quantity: 1,
                reason: null,
                from: '2026-12-05',
                to: '2026-12-07',
              }),
            ],
          };
        }
        return undefined;
      },
    });
    const items = monthItems(grid, EDIT);
    expect(items.map((item) => [item.source, item.who, item.accommodation, item.period])).toEqual([
      ['Agence Teranga', '1 studio pris', 'Studio Baobab', 'du 5 déc. au 7 déc. · 2 nuits'],
      ['Réservation', 'Aminata Diop', 'Chambre Jardin', 'du 12 déc. au 15 déc. · 3 nuits'],
    ]);
    expect(itemCountLabel(items.length)).toBe('2 éléments');
    expect(itemCountLabel(1)).toBe('1 élément');
  });
});

describe('labels', () => {
  it('labels stock, prices and one-click messages', () => {
    expect(stockLabel({ stock: 1, category: 'ROOM' })).toBe('1 chambre');
    expect(rateText(1600000)).toBe('1 600 000');
    expect(soldMessage('Chambre Jardin', '2026-12-12', 3)).toBe(
      'Chambre Jardin · 12 déc. : 3 à vendre',
    );
    expect(statusMessage('Chambre Jardin', '2026-12-12', true)).toBe(
      'Chambre Jardin · 12 déc. : fermé à la vente',
    );
  });
});
