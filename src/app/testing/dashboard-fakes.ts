import { DashboardApi } from '../core/dashboard/dashboard-api';
import {
  ArrivalItem,
  Dashboard,
  ToProcessItem,
  UnreadMessageItem,
} from '../core/dashboard/dashboard.model';
import { TEST_TODAY, testGrid } from './availability-fakes';

/** Semaine des tests : du lundi 7 au lundi 14 décembre 2026 (aujourd'hui : vendredi 11). */
export const TEST_WEEK = { from: '2026-12-07', to: '2026-12-14' } as const;

/** Demande du site en attente, à modifier. */
export function testToProcess(overrides: Partial<ToProcessItem> = {}): ToProcessItem {
  return {
    id: 1,
    reference: 'RY-0001',
    source: 'WEBSITE',
    sourceLabel: 'Site',
    isManual: false,
    guest: { firstName: 'Aminata', lastName: 'Diop' },
    checkIn: '2026-12-20',
    checkOut: '2026-12-23',
    nights: 3,
    roomCount: 1,
    adults: 2,
    children: 0,
    accommodation: {
      id: 1,
      slug: 'chambre-jardin',
      nameFr: 'Chambre Jardin',
      coverPath: '/assets/rooms/jardin.webp',
    },
    amount: 135000,
    createdAt: '2026-12-11T08:00:00.000Z',
    availability: { sufficient: true, conflicts: [] },
    ...overrides,
  };
}

/** Arrivée confirmée de la semaine, à modifier. */
export function testArrival(overrides: Partial<ArrivalItem> = {}): ArrivalItem {
  return {
    id: 2,
    reference: 'RY-0002',
    source: 'WEBSITE',
    sourceLabel: 'Site',
    guest: { firstName: 'Moussa', lastName: 'Sow' },
    checkIn: TEST_TODAY,
    checkOut: '2026-12-13',
    nights: 2,
    roomCount: 1,
    adults: 2,
    children: 0,
    accommodation: { id: 1, slug: 'chambre-jardin', nameFr: 'Chambre Jardin' },
    arrivalTime: '14:30',
    extras: [],
    airportTransfer: false,
    ...overrides,
  };
}

/** Message non lu, à modifier. */
export function testUnread(overrides: Partial<UnreadMessageItem> = {}): UnreadMessageItem {
  return {
    id: 12,
    fullName: 'Fatou Ndiaye',
    subject: 'STAY',
    subjectLabel: 'Séjour',
    excerpt: 'Bonjour, avez-vous une chambre pour quatre personnes ?',
    receivedAt: '2026-12-11T09:30:00.000Z',
    ...overrides,
  };
}

/** Tableau de bord complet (toutes les permissions), à modifier. */
export function testDashboard(overrides: Partial<Dashboard> = {}): Dashboard {
  const grid = testGrid({ from: TEST_WEEK.from, count: 7 });
  return {
    today: TEST_TODAY,
    week: TEST_WEEK,
    counts: {
      pendingReservations: 3,
      arrivals: 2,
      upcomingStays: 6,
      upcomingNights: 18,
      unreadMessages: 4,
    },
    toProcess: { total: 3, items: [testToProcess()] },
    arrivals: [
      testArrival({
        id: 3,
        reference: 'RY-0003',
        checkIn: '2026-12-09',
        guest: { firstName: 'Awa', lastName: 'Fall' },
      }),
      testArrival(),
    ],
    unreadMessages: { total: 4, items: [testUnread()] },
    weekGrid: {
      from: grid.from,
      to: grid.to,
      today: grid.today,
      accommodations: grid.accommodations,
    },
    ...overrides,
  };
}

/** Tableau de bord sans aucune permission de module : tous les blocs à null. */
export function emptyDashboard(): Dashboard {
  return testDashboard({
    counts: {
      pendingReservations: null,
      arrivals: null,
      upcomingStays: null,
      upcomingNights: null,
      unreadMessages: null,
    },
    toProcess: null,
    arrivals: null,
    unreadMessages: null,
    weekGrid: null,
  });
}

export function fakeDashboardApi() {
  return { get: vi.fn<DashboardApi['get']>() };
}
