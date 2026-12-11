/**
 * Tableau de bord simulé (`GET /admin/dashboard`) pour les captures, le balayage des largeurs et
 * les mesures de fluidité. Les blocs suivent les permissions de la personne, comme l'API : un bloc
 * sans sa permission vaut null. Noms et adresses inventés ; montants donnés tels quels (l'écran ne
 * calcule rien).
 *
 * S'ajoute à mockApi() : les autres adresses restent traitées par lui.
 */
import { Page } from '@playwright/test';
import { API_PATTERN, MockUser, json } from './mock-api';
import {
  AVAILABILITY_ACCOMMODATIONS,
  demoAvailability,
  isoToday,
  plusDays,
  rowsOf,
} from './mock-availability';

/** Toutes les permissions qui remplissent le tableau de bord. */
export const DASHBOARD_USER: MockUser & { id: number } = {
  id: 12,
  firstName: 'Awa',
  lastName: 'Ndiaye',
  email: 'awa.ndiaye@example.com',
  permissions: [
    'dashboard.view',
    'reservations.manage',
    'messages.read',
    'messages.reply',
    'availability.edit',
  ],
};

/** Réservations en lecture seulement : ni messages, ni grille, ni « Confirmer ». */
export const DASHBOARD_READER: MockUser & { id: number } = {
  id: 13,
  firstName: 'Cheikh',
  lastName: 'Fall',
  email: 'cheikh.fall@example.com',
  permissions: ['dashboard.view', 'reservations.view'],
};

/** Lundi de la semaine de `today` (semaine du lundi au dimanche, comme l'API). */
export function mondayOf(today: string): string {
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
  return plusDays(today, -((weekday + 6) % 7));
}

type Source = 'WEBSITE' | 'BOOKING' | 'PHONE' | 'WHATSAPP';
const SOURCE_LABELS: Record<Source, string> = {
  WEBSITE: 'Site',
  BOOKING: 'Booking.com',
  PHONE: 'Téléphone',
  WHATSAPP: 'WhatsApp',
};

interface Stay {
  reference: string;
  source: Source;
  firstName: string | null;
  lastName: string;
  checkIn: string;
  nights: number;
  accommodation: number;
  roomCount?: number;
  adults?: number;
  children?: number;
}

function stay(item: Stay, id: number) {
  const accommodation = AVAILABILITY_ACCOMMODATIONS.find((row) => row.id === item.accommodation)!;
  return {
    id,
    reference: item.reference,
    source: item.source,
    sourceLabel: SOURCE_LABELS[item.source],
    guest: { firstName: item.firstName, lastName: item.lastName },
    checkIn: item.checkIn,
    checkOut: plusDays(item.checkIn, item.nights),
    nights: item.nights,
    roomCount: item.roomCount ?? 1,
    adults: item.adults ?? 2,
    children: item.children ?? 0,
    accommodation: {
      id: accommodation.id,
      slug: accommodation.slug,
      nameFr: accommodation.nameFr,
    },
  };
}

export type MockDashboard = ReturnType<typeof demoDashboard>;

/** Une semaine ordinaire : 3 demandes, 3 arrivées (une passée, une aujourd'hui), 2 messages. */
export function demoDashboard(today = isoToday()) {
  const day = (offset: number) => plusDays(today, offset);
  const from = mondayOf(today);
  const to = plusDays(from, 7);
  const now = Date.now();
  const toProcess = [
    {
      ...stay(
        {
          reference: 'RY-0150',
          source: 'WEBSITE',
          firstName: 'Anna',
          lastName: 'Keller',
          checkIn: day(2),
          nights: 3,
          accommodation: 1,
        },
        150,
      ),
      isManual: false,
      amount: 397500,
      createdAt: new Date(now - 2 * 3_600_000).toISOString(),
      availability: { sufficient: true, conflicts: [] },
    },
    {
      ...stay(
        {
          reference: 'RY-0151',
          source: 'PHONE',
          firstName: 'Ousmane',
          lastName: 'Ba',
          checkIn: day(5),
          nights: 2,
          accommodation: 2,
          roomCount: 2,
          children: 1,
        },
        151,
      ),
      isManual: true,
      amount: null,
      createdAt: new Date(now - 26 * 3_600_000).toISOString(),
      availability: {
        sufficient: false,
        conflicts: [{ accommodationId: 2, night: day(5), requested: 2, available: 1 }],
      },
    },
    {
      ...stay(
        {
          reference: 'RY-0152',
          source: 'WEBSITE',
          firstName: 'Claire',
          lastName: 'Martin',
          checkIn: day(12),
          nights: 4,
          accommodation: 3,
        },
        152,
      ),
      isManual: false,
      amount: 520000,
      createdAt: new Date(now - 50 * 3_600_000).toISOString(),
      availability: { sufficient: true, conflicts: [] },
    },
  ].map((item) => ({
    ...item,
    accommodation: { ...item.accommodation, coverPath: null as string | null },
    amount: item.amount as number | null,
    availability: item.availability as {
      sufficient: boolean;
      conflicts: Record<string, string | number>[];
    },
  }));
  const arrivals = [
    {
      ...stay(
        {
          reference: 'RY-0140',
          source: 'WEBSITE',
          firstName: 'Moussa',
          lastName: 'Sow',
          checkIn: today,
          nights: 2,
          accommodation: 1,
        },
        140,
      ),
      arrivalTime: '14:30',
      extras: ['Transfert aéroport → hôtel'],
      airportTransfer: true,
    },
    {
      ...stay(
        {
          reference: 'RY-0141',
          source: 'BOOKING',
          firstName: 'Fatou',
          lastName: 'Diallo',
          checkIn: plusDays(to, -1) > today ? plusDays(to, -1) : today,
          nights: 3,
          accommodation: 2,
        },
        141,
      ),
      arrivalTime: null,
      extras: [],
      airportTransfer: false,
    },
    ...(from < today
      ? [
          {
            ...stay(
              {
                reference: 'RY-0139',
                source: 'WEBSITE' as const,
                firstName: 'Aminata',
                lastName: 'Diop',
                checkIn: from,
                nights: 1,
                accommodation: 3,
              },
              139,
            ),
            arrivalTime: '18:00',
            extras: [],
            airportTransfer: false,
          },
        ]
      : []),
  ];
  const unread = [
    {
      id: 31,
      fullName: 'Ibrahima Sarr',
      subject: 'EVENT',
      subjectLabel: 'Un séminaire ou un événement',
      excerpt:
        'Bonjour, nous organisons un séminaire de deux jours pour une vingtaine de personnes…',
      receivedAt: new Date(now - 40 * 60_000).toISOString(),
    },
    {
      id: 30,
      fullName: 'Julie Bernard',
      subject: 'STAY',
      subjectLabel: 'Un séjour',
      excerpt: 'Est-il possible d’arriver tôt le matin ?',
      receivedAt: new Date(now - 30 * 3_600_000).toISOString(),
    },
  ];
  return {
    today,
    week: { from, to },
    counts: {
      pendingReservations: toProcess.length as number | null,
      arrivals: arrivals.length as number | null,
      upcomingStays: 7 as number | null,
      upcomingNights: 23 as number | null,
      unreadMessages: unread.length as number | null,
    },
    toProcess: { total: toProcess.length, items: toProcess } as {
      total: number;
      items: typeof toProcess;
    } | null,
    arrivals: arrivals as typeof arrivals | null,
    unreadMessages: { total: unread.length, items: unread } as {
      total: number;
      items: typeof unread;
    } | null,
    weekGrid: {
      from,
      to,
      today,
      accommodations: rowsOf(demoAvailability(today), AVAILABILITY_ACCOMMODATIONS, from, to, true),
    } as { from: string; to: string; today: string; accommodations: unknown[] } | null,
  };
}

/** Noms, textes et montants très longs, sans espace à couper (balayage des largeurs). */
export function longDashboard(today = isoToday()): MockDashboard {
  const base = demoDashboard(today);
  const long = 'Marie-Charlotte-Évangéline-Anne-Sophie';
  return {
    ...base,
    counts: { ...base.counts, pendingReservations: 12345, upcomingNights: 987654 },
    toProcess: base.toProcess && {
      total: 12345,
      items: base.toProcess.items.map((item) => ({
        ...item,
        reference: `${item.reference}`,
        guest: { firstName: long, lastName: 'de-La-Tour-Ndiaye-Diallo-Sarr' },
        accommodation: {
          ...item.accommodation,
          nameFr: 'Suite-Présidentielle-Vue-Mer-Avec-Terrasse-Panoramique',
        },
        amount: item.amount === null ? null : 123456789,
      })),
    },
    arrivals:
      base.arrivals &&
      base.arrivals.map((item) => ({
        ...item,
        guest: { firstName: long, lastName: 'de-La-Tour-Ndiaye-Diallo-Sarr' },
        accommodation: {
          ...item.accommodation,
          nameFr: 'Suite-Présidentielle-Vue-Mer-Avec-Terrasse-Panoramique',
        },
        sourceLabel: item.source === 'WEBSITE' ? item.sourceLabel : 'Agence-de-voyage-partenaire',
      })),
    unreadMessages: base.unreadMessages && {
      total: 4321,
      items: base.unreadMessages.items.map((item) => ({
        ...item,
        fullName: `${long} de-La-Tour-Ndiaye-Diallo-Sarr`,
        excerpt: 'mot-sans-espace-'.repeat(12),
      })),
    },
  };
}

/** Comme l'API : un bloc sans sa permission vaut null. */
export function scoped(dashboard: MockDashboard, user: MockUser): MockDashboard {
  const owned = new Set(user.isSuperadmin ? ['*'] : (user.permissions ?? []));
  const has = (...codes: string[]) => owned.has('*') || codes.some((code) => owned.has(code));
  const reservations = has('reservations.view', 'reservations.manage');
  const messages = has('messages.read', 'messages.reply');
  const availability = has('availability.view', 'availability.edit');
  return {
    ...dashboard,
    counts: {
      pendingReservations: reservations ? dashboard.counts.pendingReservations : null,
      arrivals: reservations ? dashboard.counts.arrivals : null,
      upcomingStays: reservations ? dashboard.counts.upcomingStays : null,
      upcomingNights: reservations ? dashboard.counts.upcomingNights : null,
      unreadMessages: messages ? dashboard.counts.unreadMessages : null,
    },
    toProcess: reservations ? dashboard.toProcess : null,
    arrivals: reservations ? dashboard.arrivals : null,
    unreadMessages: messages ? dashboard.unreadMessages : null,
    weekGrid: availability ? dashboard.weekGrid : null,
  };
}

/** Simule `GET /admin/dashboard` ; renvoie le nombre de lectures (actualisation). */
export async function mockDashboard(
  page: Page,
  dashboard: MockDashboard = demoDashboard(),
  user: MockUser = DASHBOARD_USER,
): Promise<{ reads: () => number }> {
  let reads = 0;
  await page.route(API_PATTERN, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace(/^.*\/api/, '');
    if (request.method() === 'GET' && path === '/admin/dashboard') {
      reads += 1;
      return json(route, 200, scoped(dashboard, user));
    }
    return route.fallback();
  });
  return { reads: () => reads };
}
