import { testCell, testGrid } from '../../testing/availability-fakes';
import {
  emptyDashboard,
  testArrival,
  testDashboard,
  testToProcess,
  testUnread,
} from '../../testing/dashboard-fakes';
import {
  arrivalDaysNote,
  arrivalRows,
  kpis,
  messageRows,
  toProcessRows,
  todayTitle,
  weekCell,
  weekDays,
  weekRows,
  weekTitle,
} from './dashboard-view';

const SITE = 'https://www.example.com';

describe('dashboard view', () => {
  it('titles the day like the template', () => {
    expect(todayTitle('2026-12-11')).toBe('Vendredi 11 décembre 2026');
  });

  it('lists the arrival days, months written once', () => {
    expect(arrivalDaysNote([])).toBe('aucune cette semaine');
    expect(arrivalDaysNote(['2026-12-12'])).toBe('le 12 déc.');
    expect(arrivalDaysNote(['2026-12-15', '2026-12-12', '2026-12-14', '2026-12-12'])).toBe(
      'les 12, 14 et 15 déc.',
    );
    expect(arrivalDaysNote(['2026-11-30', '2026-12-02'])).toBe('les 30 nov. et 2 déc.');
  });

  it('builds the four indicators with their links', () => {
    const items = kpis(testDashboard());
    expect(items.map(({ label, value, note }) => [label, value, note])).toEqual([
      ['À traiter', '3', 'demandes et réservations en attente'],
      ['Arrivées', '2', 'les 9 et 11 déc.'],
      ['Séjours à venir', '6', '18 nuits au total'],
      ['Messages non lus', '4', 'formulaire de contact'],
    ]);
    expect(items.map(({ link }) => link)).toEqual([
      { path: '/reservations', query: { status: 'PENDING' } },
      { path: '/availability', query: { from: '2026-12-07' } },
      { path: '/reservations', query: { status: 'CONFIRMED' } },
      { path: '/messages', query: { unread: '1' } },
    ]);
  });

  it('says « tout est traité » and skips the indicators the API leaves null', () => {
    const dashboard = testDashboard({
      counts: {
        pendingReservations: 0,
        arrivals: 0,
        upcomingStays: 0,
        upcomingNights: 0,
        unreadMessages: null,
      },
      arrivals: [],
    });
    expect(kpis(dashboard).map(({ key, note }) => [key, note])).toEqual([
      ['pending', 'tout est traité'],
      ['arrivals', 'aucune cette semaine'],
      ['upcoming', '0 nuit au total'],
    ]);
    expect(kpis(emptyDashboard())).toEqual([]);
  });

  it('writes the « À traiter » rows from the API amounts only', () => {
    const [site, manual] = toProcessRows(
      [
        testToProcess(),
        testToProcess({
          reference: 'RY-0004',
          source: 'PHONE',
          sourceLabel: 'Téléphone',
          isManual: true,
          amount: null,
          roomCount: 2,
          children: 1,
          accommodation: { id: 2, slug: 'studio-baobab', nameFr: 'Studio Baobab', coverPath: null },
          availability: {
            sufficient: false,
            conflicts: [
              { accommodationId: 2, night: '2026-12-21', requested: 2, available: 1 },
              { accommodationId: 2, night: '2026-12-20', requested: 2, available: 0 },
            ],
          },
        }),
      ],
      SITE,
      2026,
    );
    expect(site).toEqual({
      reference: 'RY-0001',
      client: 'Aminata Diop',
      details: 'Chambre Jardin · 20 → 23 déc. · 2 adultes',
      image: `${SITE}/assets/rooms/jardin.webp`,
      amount: '135 000 FCFA',
      received: 'reçue le 11 déc.',
      alert: null,
      link: { path: '/reservations/RY-0001' },
      confirmLink: { path: '/reservations/RY-0001', query: { action: 'confirm' } },
    });
    expect(manual?.image).toBeNull();
    expect(manual?.amount).toBe('Montant à définir');
    expect(manual?.details).toBe('Studio Baobab · 20 → 23 déc. · 2 adultes, 1 enfant · 2 chambres');
    expect(manual?.received).toBe('Téléphone · saisie le 11 déc.');
    expect(manual?.alert).toBe('Plus assez de chambres libres (nuits du 20 déc., 21 déc.)');
  });

  it('says the studio is taken when the week grid gives its category', () => {
    const item = testToProcess({
      accommodation: { id: 2, slug: 'studio-baobab', nameFr: 'Studio Baobab', coverPath: null },
      availability: {
        sufficient: false,
        conflicts: [{ accommodationId: 2, night: '2026-12-20', requested: 1, available: 0 }],
      },
    });
    const [row] = toProcessRows([item], SITE, 2026, (id) => (id === 2 ? 'STUDIO' : 'ROOM'));
    expect(row?.alert).toBe('Studio déjà pris (nuits du 20 déc.)');
  });

  it("puts today's arrivals first, then the coming ones, then the past ones", () => {
    const rows = arrivalRows(
      [
        testArrival({ reference: 'RY-0010', checkIn: '2026-12-08' }),
        testArrival({ reference: 'RY-0011', checkIn: '2026-12-13', airportTransfer: true }),
        testArrival({
          reference: 'RY-0012',
          source: 'BOOKING',
          sourceLabel: 'Booking.com',
          arrivalTime: null,
        }),
        testArrival({ reference: 'RY-0013', checkIn: '2026-12-12', nights: 1 }),
      ],
      '2026-12-11',
    );
    expect(rows.map(({ reference }) => reference)).toEqual([
      'RY-0012',
      'RY-0013',
      'RY-0011',
      'RY-0010',
    ]);
    expect(
      rows.map(({ weekday, day, isToday, isPast }) => [weekday, day, isToday, isPast]),
    ).toEqual([
      ['ven', '11', true, false],
      ['sam', '12', false, false],
      ['dim', '13', false, false],
      ['mar', '8', false, true],
    ]);
    expect(rows.map(({ extra }) => extra)).toEqual([
      'Via Booking.com',
      'Arrivée prévue 14:30',
      'Transfert aéroport → hôtel demandé',
      'Arrivée prévue 14:30',
    ]);
    expect(rows[1]?.details).toBe('Chambre Jardin · 1 nuit');
    expect(rows[0]?.link).toEqual({ path: '/reservations/RY-0012' });
  });

  it('shows the arrival time as typed, never as a number, and nothing when it is empty', () => {
    const extra = (arrivalTime: string | null, source: 'WEBSITE' | 'PHONE' = 'WEBSITE') =>
      arrivalRows([testArrival({ arrivalTime, source, sourceLabel: 'Téléphone' })], '2026-12-11')[0]
        ?.extra;
    expect(extra('vers 14 h')).toBe('Arrivée prévue vers 14 h');
    expect(extra('  En fin de journée ')).toBe('Arrivée prévue En fin de journée');
    expect(extra('')).toBe('');
    expect(extra('   ')).toBe('');
    expect(extra(null)).toBe('');
    expect(extra('', 'PHONE')).toBe('Via Téléphone');
    expect(extra('vers 14 h', 'PHONE')).toBe('Via Téléphone · Arrivée prévue vers 14 h');
    expect(extra('vers 14 h')).not.toContain('NaN');
  });

  it('writes the unread messages with their link', () => {
    const now = new Date(2026, 11, 11, 18, 0);
    const [row] = messageRows(
      [testUnread({ receivedAt: new Date(2026, 11, 11, 9, 5).toISOString() })],
      now,
    );
    expect(row).toEqual({
      id: 12,
      name: 'Fatou Ndiaye',
      when: "aujourd'hui, 9 h 05",
      subject: 'Séjour',
      excerpt: 'Bonjour, avez-vous une chambre pour quatre personnes ?',
      link: { path: '/messages/12' },
    });
  });

  it('titles the week, its month written once', () => {
    expect(weekTitle('2026-12-07', '2026-12-14')).toBe('Cette semaine · 7 – 13 déc.');
    expect(weekTitle('2026-12-28', '2027-01-04')).toBe('Cette semaine · 28 déc. – 3 janv.');
  });

  it('labels the seven days and marks today', () => {
    const days = weekDays(['2026-12-07', '2026-12-11'], '2026-12-11');
    expect(days).toEqual([
      { night: '2026-12-07', label: 'lun 7', isToday: false },
      { night: '2026-12-11', label: 'ven 11', isToday: true },
    ]);
  });

  it('colours each cell like the template and links it to the availability', () => {
    const room = { nameFr: 'Chambre Jardin', stock: 4, category: 'ROOM' as const };
    const studio = { nameFr: 'Studio Baobab', stock: 1, category: 'STUDIO' as const };
    const today = '2026-12-11';
    const cell = (
      accommodation: typeof room | typeof studio,
      overrides: Parameters<typeof testCell>[1],
    ) => weekCell(accommodation, testCell('2026-12-12', overrides), today);

    expect(cell(room, {})).toMatchObject({ kind: 'free', text: '' });
    expect(cell(room, { freeRooms: 2, booked: 1, soldElsewhere: 1 })).toMatchObject({
      kind: 'part',
      text: '2',
      title: 'Chambre Jardin · nuit du sam. 12 déc. 2026 · 2 chambres libres sur 4 (2 réservées)',
    });
    expect(cell(room, { freeRooms: 0, booked: 4 }).kind).toBe('site');
    expect(cell(room, { freeRooms: 0, maintenance: 4 }).kind).toBe('bloc');
    expect(cell(room, { pending: 1 })).toMatchObject({
      kind: 'wait',
      title: 'Chambre Jardin · nuit du sam. 12 déc. 2026 · 4 chambres libres sur 4 · 1 en attente',
    });
    expect(cell(room, { freeRooms: 0, closed: true }).title).toContain('fermé à la vente');

    expect(cell(studio, { freeRooms: 0, booked: 1 })).toMatchObject({ kind: 'site', text: '' });
    expect(cell(studio, { freeRooms: 0, maintenance: 1 }).kind).toBe('bloc');
    expect(cell(studio, { freeRooms: 0, closed: true }).title).toContain('fermé à la vente');
    expect(cell(studio, { pending: 1 }).kind).toBe('wait');
    expect(cell(studio, { freeRooms: 1 })).toMatchObject({
      kind: 'free',
      link: { path: '/availability', query: { from: '2026-12-12' } },
      isPast: false,
    });

    const past = weekCell(studio, testCell('2026-12-08', { freeRooms: 1 }), today);
    expect(past.isPast).toBe(true);
    expect(past.title).toBe('Studio Baobab · nuit du mar. 8 déc. 2026 · libre · nuit passée');
  });

  it('builds a row per accommodation', () => {
    const grid = testGrid({ from: '2026-12-07', count: 7 });
    const rows = weekRows(grid.accommodations, '2026-12-11');
    expect(rows.map(({ name, cells }) => [name, cells.length])).toEqual([
      ['Chambre Jardin', 7],
      ['Studio Baobab', 7],
    ]);
  });
});
