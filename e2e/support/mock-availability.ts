/**
 * Disponibilités simulées pour les captures, le balayage des largeurs et les mesures de fluidité :
 * grille (`GET /admin/availability`) calculée ici pour la période demandée, actions en un clic et
 * « Chambres prises par type » (`POST /admin/availability/changes`), lots (lecture, modification,
 * levée). Les nuits occupées sont placées par rapport à aujourd'hui (comme le template, qui part
 * de la date du jour). Données inventées (@example.com pour les personnes), prix écrits ici comme
 * l'API les renverrait : le back-office ne calcule aucun montant.
 *
 * S'ajoute à mockApi() et mockReservations() (hébergements, services, fiches) : les autres
 * adresses restent traitées par eux.
 */
import { Page } from '@playwright/test';
import { API_PATTERN, MockUser, json } from './mock-api';
import { E2E } from './env';

/** Réception : modifie les disponibilités et saisit des réservations. */
export const AVAILABILITY_EDITOR: MockUser & { id: number } = {
  id: 5,
  firstName: 'Awa',
  lastName: 'Ndiaye',
  email: 'awa.ndiaye@example.com',
  permissions: ['availability.edit', 'reservations.view', 'reservations.manage'],
};

/** Lecture seule (sans réservations : les noms des clients n'arrivent pas). */
export const AVAILABILITY_READER: MockUser & { id: number } = {
  id: 6,
  firstName: 'Ibrahima',
  lastName: 'Fall',
  email: 'ibrahima.fall@example.com',
  permissions: ['availability.view'],
};

const SOURCES = [
  ['BOOKING', 'Booking.com'],
  ['AIRBNB', 'Airbnb'],
  ['WHATSAPP', 'WhatsApp'],
  ['PHONE', 'Téléphone'],
  ['EMAIL', 'E-mail'],
  ['WALK_IN', 'Sur place'],
  ['AGENCY', 'Agence'],
  ['OTHER', 'Autre'],
].map(([code, label]) => ({ code, label }));

const REASONS = [
  ['WORKS', 'Travaux'],
  ['UPKEEP', 'Entretien'],
  ['CLOSURE', 'Fermeture'],
  ['OTHER', 'Autre'],
].map(([code, label]) => ({ code, label }));

export interface MockAccommodation {
  readonly id: number;
  readonly slug: string;
  readonly nameFr: string;
  readonly category: 'ROOM' | 'STUDIO';
  readonly stock: number;
  readonly nightlyRate: number | null;
}

/** Mêmes identifiants que MOCK_ACCOMMODATIONS (fenêtre de saisie). */
export const AVAILABILITY_ACCOMMODATIONS: MockAccommodation[] = [
  {
    id: 1,
    slug: 'chambre-jardin',
    nameFr: 'Chambre Jardin',
    category: 'ROOM',
    stock: 4,
    nightlyRate: 132500,
  },
  {
    id: 2,
    slug: 'suite-terrasse',
    nameFr: 'Suite Terrasse',
    category: 'ROOM',
    stock: 2,
    nightlyRate: 160000,
  },
  {
    id: 3,
    slug: 'studio-patio',
    nameFr: 'Studio Patio',
    category: 'STUDIO',
    stock: 1,
    nightlyRate: null,
  },
];

interface Reservation {
  readonly accommodationId: number;
  readonly status: 'CONFIRMED' | 'PENDING';
  readonly reference: string;
  readonly guestName: string;
  readonly rooms: number;
  readonly checkIn: string;
  readonly checkOut: string;
}

interface Batch {
  readonly batchId: string;
  readonly type: 'SOLD_ELSEWHERE' | 'MAINTENANCE' | 'CLOSED';
  readonly accommodationId: number;
  from: string;
  to: string;
  quantity: number | null;
  readonly source: string | null;
  reason: string | null;
  note: string | null;
}

/** État simulé, modifié par les actions (une page = un état). */
export interface AvailabilityState {
  readonly today: string;
  readonly reservations: Reservation[];
  readonly batches: Batch[];
  nextBatch: number;
}

export function isoToday(): string {
  return new Date().toISOString().slice(0, 10);
}

export function plusDays(iso: string, days: number): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Un mois chargé : réservations, ventes ailleurs, travaux, une nuit fermée. */
export function demoAvailability(today = isoToday()): AvailabilityState {
  const day = (offset: number) => plusDays(today, offset);
  return {
    today,
    reservations: [
      {
        accommodationId: 1,
        status: 'CONFIRMED',
        reference: 'RY-0142',
        guestName: 'Aminata Diop',
        rooms: 2,
        checkIn: day(1),
        checkOut: day(4),
      },
      {
        accommodationId: 1,
        status: 'PENDING',
        reference: 'RY-0143',
        guestName: 'Anna Keller',
        rooms: 1,
        checkIn: day(2),
        checkOut: day(3),
      },
      {
        accommodationId: 2,
        status: 'CONFIRMED',
        reference: 'RY-0144',
        guestName: 'Moussa Sow',
        rooms: 1,
        checkIn: day(5),
        checkOut: day(9),
      },
      {
        accommodationId: 3,
        status: 'CONFIRMED',
        reference: 'RY-0145',
        guestName: 'Claire Martin',
        rooms: 1,
        checkIn: day(8),
        checkOut: day(15),
      },
    ],
    batches: [
      {
        batchId: '6f1d2c3b-0000-4000-8000-000000000001',
        type: 'SOLD_ELSEWHERE',
        accommodationId: 1,
        from: day(2),
        to: day(5),
        quantity: 1,
        source: 'BOOKING',
        reason: null,
        note: null,
      },
      {
        batchId: '6f1d2c3b-0000-4000-8000-000000000002',
        type: 'MAINTENANCE',
        accommodationId: 2,
        // Dès aujourd'hui : toujours parmi les premières lignes de « Ce mois-ci », quel que soit le
        // jour du mois (à J+12, il sortait du mois après le 19).
        from: day(0),
        to: day(3),
        quantity: 1,
        source: null,
        reason: 'WORKS',
        note: 'Peinture de la salle de bain',
      },
      {
        batchId: '6f1d2c3b-0000-4000-8000-000000000003',
        type: 'CLOSED',
        accommodationId: 3,
        from: day(20),
        to: day(22),
        quantity: null,
        source: null,
        reason: null,
        note: null,
      },
    ],
    nextBatch: 10,
  };
}

function nightsOf(from: string, to: string): string[] {
  const nights: string[] = [];
  for (let night = from; night < to; night = plusDays(night, 1)) {
    nights.push(night);
  }
  return nights;
}

function cell(
  state: AvailabilityState,
  accommodation: MockAccommodation,
  night: string,
  withReservations: boolean,
) {
  const reservations = state.reservations.filter(
    (item) =>
      item.accommodationId === accommodation.id && item.checkIn <= night && night < item.checkOut,
  );
  const batches = state.batches.filter(
    (item) => item.accommodationId === accommodation.id && item.from <= night && night < item.to,
  );
  const sum = (items: { quantity: number | null }[]) =>
    items.reduce((total, item) => total + (item.quantity ?? 0), 0);
  const booked = reservations
    .filter((item) => item.status === 'CONFIRMED')
    .reduce((total, item) => total + item.rooms, 0);
  const pending = reservations
    .filter((item) => item.status === 'PENDING')
    .reduce((total, item) => total + item.rooms, 0);
  const soldElsewhere = sum(batches.filter((item) => item.type === 'SOLD_ELSEWHERE'));
  const maintenance = sum(batches.filter((item) => item.type === 'MAINTENANCE'));
  const closed = batches.some((item) => item.type === 'CLOSED');
  const used = booked + soldElsewhere + maintenance;
  return {
    night,
    freeRooms: closed ? 0 : Math.max(0, accommodation.stock - used),
    booked,
    pending,
    soldElsewhere,
    maintenance,
    closed,
    overbooked: used > accommodation.stock,
    entries: [
      ...(withReservations
        ? reservations.map((item) => ({
            kind: 'RESERVATION',
            status: item.status,
            reference: item.reference,
            guestName: item.guestName,
            rooms: item.rooms,
            checkIn: item.checkIn,
            checkOut: item.checkOut,
          }))
        : []),
      ...batches.map((item) => ({
        kind: 'BLOCK',
        type: item.type,
        quantity: item.quantity,
        source: item.source,
        otherSource: null,
        reason: item.reason,
        note: item.note,
        batchId: item.batchId,
        from: item.from,
        to: item.to,
      })),
    ],
  };
}

export function rowsOf(
  state: AvailabilityState,
  accommodations: MockAccommodation[],
  from: string,
  to: string,
  withReservations: boolean,
) {
  return accommodations.map((accommodation) => ({
    ...accommodation,
    isPublished: true,
    nights: nightsOf(from, to).map((night) => cell(state, accommodation, night, withReservations)),
  }));
}

function batchView(state: AvailabilityState, batch: Batch) {
  const accommodation = AVAILABILITY_ACCOMMODATIONS.find(({ id }) => id === batch.accommodationId)!;
  return {
    batchId: batch.batchId,
    type: batch.type,
    status:
      batch.to <= state.today ? 'FINISHED' : batch.from < state.today ? 'IN_PROGRESS' : 'UPCOMING',
    from: batch.from,
    to: batch.to,
    nightCount: nightsOf(batch.from, batch.to).length,
    quantity: batch.quantity,
    source: batch.source,
    otherSource: null,
    reason: batch.reason,
    note: batch.note,
    accommodations: [
      { id: accommodation.id, slug: accommodation.slug, nameFr: accommodation.nameFr },
    ],
    createdAt: `${state.today}T08:00:00.000Z`,
    createdBy: { id: 5, firstName: 'Awa', lastName: 'Ndiaye' },
    nights: [],
  };
}

interface ChangeBody {
  readonly action: string;
  readonly accommodationIds?: number[];
  readonly from?: string;
  readonly to?: string;
  readonly quantity?: number;
  readonly source?: string;
  readonly reason?: string;
  readonly note?: string | null;
  readonly rows?: { accommodationId: number; from: string; to: string; taken: number }[];
}

/** Applique une modification (règles simplifiées : assez pour les captures et la fluidité). */
function applyChange(state: AvailabilityState, body: ChangeBody) {
  const id = () => `6f1d2c3b-0000-4000-8000-${String(state.nextBatch++).padStart(12, '0')}`;
  const ranges: { accommodationId: number; from: string; to: string }[] = [];
  if (body.action === 'SET_SOLD_ELSEWHERE') {
    for (const row of body.rows ?? []) {
      state.batches.push({
        batchId: id(),
        type: 'SOLD_ELSEWHERE',
        accommodationId: row.accommodationId,
        from: row.from,
        to: row.to,
        quantity: row.taken,
        source: body.source ?? 'BOOKING',
        reason: null,
        note: null,
      });
      ranges.push(row);
    }
    return ranges;
  }
  for (const accommodationId of body.accommodationIds ?? []) {
    const range = { accommodationId, from: body.from!, to: body.to! };
    ranges.push(range);
    const covering = (type: Batch['type']) =>
      state.batches.findIndex(
        (item) =>
          item.type === type &&
          item.accommodationId === accommodationId &&
          item.from <= range.from &&
          range.from < item.to,
      );
    switch (body.action) {
      case 'SELL_ELSEWHERE':
      case 'BLOCK_MAINTENANCE':
      case 'CLOSE':
        state.batches.push({
          batchId: id(),
          type:
            body.action === 'SELL_ELSEWHERE'
              ? 'SOLD_ELSEWHERE'
              : body.action === 'CLOSE'
                ? 'CLOSED'
                : 'MAINTENANCE',
          ...range,
          quantity: body.action === 'CLOSE' ? null : (body.quantity ?? 1),
          source: body.action === 'SELL_ELSEWHERE' ? (body.source ?? 'BOOKING') : null,
          reason: body.action === 'BLOCK_MAINTENANCE' ? (body.reason ?? 'WORKS') : null,
          note: body.note ?? null,
        });
        break;
      case 'CANCEL_SALE':
      case 'REOPEN': {
        const index = covering(body.action === 'REOPEN' ? 'CLOSED' : 'SOLD_ELSEWHERE');
        if (index >= 0) {
          state.batches.splice(index, 1);
        }
        break;
      }
    }
  }
  return ranges;
}

export async function mockAvailability(
  page: Page,
  state: AvailabilityState = demoAvailability(),
  user: MockUser = AVAILABILITY_EDITOR,
): Promise<void> {
  const withReservations = (user.permissions ?? []).some((code) =>
    ['reservations.view', 'reservations.manage'].includes(code),
  );
  await page.route(API_PATTERN, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^.*\/api/, '');
    const method = request.method();
    if (method === 'GET' && path === '/admin/availability') {
      const from = url.searchParams.get('from')!;
      const to = url.searchParams.get('to')!;
      return json(route, 200, {
        from,
        to,
        today: state.today,
        sources: SOURCES,
        reasons: REASONS,
        accommodations: rowsOf(state, AVAILABILITY_ACCOMMODATIONS, from, to, withReservations),
      });
    }
    if (method === 'POST' && path === '/admin/availability/changes') {
      const body = request.postDataJSON() as ChangeBody;
      const ranges = applyChange(state, body);
      return json(route, 200, {
        batchIds: ranges.map(() => null),
        accommodations: ranges.flatMap((range) =>
          rowsOf(
            state,
            AVAILABILITY_ACCOMMODATIONS.filter(({ id }) => id === range.accommodationId),
            range.from,
            range.to,
            withReservations,
          ),
        ),
      });
    }
    const match = /^\/admin\/availability\/batches\/([\w-]+)$/.exec(path);
    if (match) {
      const index = state.batches.findIndex(({ batchId }) => batchId === match[1]);
      const batch = state.batches[index];
      if (!batch) {
        return json(route, 404, {
          statusCode: 404,
          code: 'BATCH_NOT_FOUND',
          message: 'Batch not found',
        });
      }
      if (method === 'GET') {
        return json(route, 200, batchView(state, batch));
      }
      if (method === 'PATCH') {
        Object.assign(batch, request.postDataJSON());
        return json(route, 200, batchView(state, batch));
      }
      if (method === 'DELETE') {
        state.batches.splice(index, 1);
        return route.fulfill({
          status: 204,
          headers: {
            'access-control-allow-origin': E2E.boUrl,
            'access-control-allow-credentials': 'true',
          },
        });
      }
    }
    return route.fallback();
  });
}

/** Beaucoup de lots dans le mois (fluidité, « Tout le mois ») : une vente ailleurs par nuit. */
export function busyAvailability(today = isoToday()): AvailabilityState {
  const state = demoAvailability(today);
  for (let offset = 0; offset < 28; offset++) {
    state.batches.push({
      batchId: `6f1d2c3b-0000-4000-8000-${String(100 + offset).padStart(12, '0')}`,
      type: 'SOLD_ELSEWHERE',
      accommodationId: 2,
      from: plusDays(today, offset),
      to: plusDays(today, offset + 1),
      quantity: 1,
      source: offset % 2 ? 'AIRBNB' : 'WHATSAPP',
      reason: null,
      note: null,
    });
  }
  return state;
}
