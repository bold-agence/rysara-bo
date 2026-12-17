/**
 * Réservations simulées pour les captures, le balayage des largeurs et les mesures de fluidité :
 * liste (filtres et pages appliqués ici), fiches, hébergements (`/admin/accommodations/options`),
 * services, devis et aperçus d'e-mails. Données inventées (@example.com), séjours en décembre 2026.
 * S'ajoute à mockApi() : les autres adresses (session, préflight CORS) restent traitées par lui.
 * Les montants sont écrits ici comme l'API les renverrait : le back-office ne calcule rien.
 * Photo principale : chemin `/assets/…` servi par serveSitePhotos() ; une sans texte alternatif
 * (repli sur le nom) et une sans photo (rien d'affiché).
 */
import { Page } from '@playwright/test';
import { serveSitePhotos } from './mock-accommodations';
import { API_PATTERN, MockUser, json } from './mock-api';

export const MOCK_ACCOMMODATIONS = [
  {
    id: 1,
    slug: 'chambre-jardin',
    category: 'ROOM' as const,
    nameFr: 'Chambre Jardin',
    nameEn: 'Garden Room',
    photo: {
      path: '/assets/chambre-standard.webp',
      altFr: 'Chambre Jardin, lit double',
      altEn: 'Garden Room, double bed',
    },
    isPublished: true,
    stock: 4,
    maxAdults: 2,
    maxChildren: 1,
  },
  {
    id: 2,
    slug: 'suite-terrasse',
    category: 'ROOM' as const,
    nameFr: 'Suite Terrasse',
    nameEn: 'Terrace Suite',
    photo: { path: '/assets/chambre-deluxe.webp', altFr: null, altEn: null },
    isPublished: true,
    stock: 1,
    maxAdults: 3,
    maxChildren: 0,
  },
  {
    id: 3,
    slug: 'studio-patio',
    category: 'STUDIO' as const,
    nameFr: 'Studio Patio',
    nameEn: 'Patio Studio',
    photo: {
      path: '/assets/chambre-plateau.webp',
      altFr: 'Studio Patio, coin cuisine',
      altEn: 'Patio Studio, kitchenette',
    },
    isPublished: true,
    stock: 1,
    maxAdults: 2,
    maxChildren: 0,
  },
  {
    id: 4,
    slug: 'bungalow-ancien',
    category: 'ROOM' as const,
    nameFr: 'Bungalow ancien',
    nameEn: 'Old bungalow',
    photo: null,
    isPublished: false,
    stock: 2,
    maxAdults: 2,
    maxChildren: 2,
  },
];

export const MOCK_EXTRAS = [
  {
    code: 'BREAKFAST',
    name: { fr: 'Petit-déjeuner', en: 'Breakfast' },
    price: 5000,
    billing: 'PER_NIGHT',
    onRequest: false,
  },
  {
    code: 'TRANSFER',
    name: { fr: 'Transfert aéroport', en: 'Airport transfer' },
    price: 20000,
    billing: 'FLAT',
    onRequest: false,
  },
  {
    code: 'CAR',
    name: { fr: 'Voiture avec chauffeur', en: 'Car with driver' },
    price: null,
    billing: 'PER_DAY',
    onRequest: true,
  },
];

/** Personne de la réception : voit et gère les réservations, crée des indisponibilités. */
export const RESERVATIONS_MANAGER: MockUser & { id: number } = {
  id: 3,
  firstName: 'Mariama',
  lastName: 'Sarr',
  email: 'mariama.sarr@example.com',
  permissions: ['reservations.view', 'reservations.manage', 'availability.edit'],
};

/** Personne en lecture seule. */
export const RESERVATIONS_READER: MockUser & { id: number } = {
  id: 4,
  firstName: 'Fatou',
  lastName: 'Ba',
  email: 'fatou.ba@example.com',
  permissions: ['reservations.view'],
};

type Status = 'PENDING' | 'CONFIRMED' | 'DECLINED' | 'CANCELLED' | 'EXPIRED';
const SOURCE_LABELS: Record<string, string> = {
  WEBSITE: 'Site',
  BOOKING: 'Booking.com',
  AIRBNB: 'Airbnb',
  WHATSAPP: 'WhatsApp',
  PHONE: 'Téléphone',
  EMAIL: 'E-mail',
  WALK_IN: 'Sur place',
  OTHER: 'Autre',
};

interface Seed {
  readonly firstName: string | null;
  readonly lastName: string;
  readonly status: Status;
  readonly source: string;
  readonly accommodation: number;
  readonly checkIn: string;
  readonly nights: number;
  readonly adults: number;
  readonly children?: number;
  readonly roomCount?: number;
  readonly amount: number | null;
  readonly email?: boolean;
  readonly language?: 'fr' | 'en';
  readonly message?: string;
  readonly extras?: boolean;
  readonly conflict?: boolean;
}

const SEEDS: Seed[] = [
  {
    firstName: 'Aminata',
    lastName: 'Diop',
    status: 'PENDING',
    source: 'WEBSITE',
    accommodation: 2,
    checkIn: '2026-12-18',
    nights: 3,
    adults: 2,
    children: 1,
    amount: 395000,
    message:
      "Nous arriverons tard le soir, vers 22 h. Est-il possible de prévoir un lit d'appoint pour notre fille ?",
    extras: true,
    conflict: true,
  },
  {
    firstName: 'Jean',
    lastName: 'Martin',
    status: 'PENDING',
    source: 'WEBSITE',
    accommodation: 1,
    checkIn: '2026-12-22',
    nights: 5,
    adults: 2,
    amount: 425000,
    language: 'en',
  },
  {
    firstName: 'Ousmane',
    lastName: 'Ba',
    status: 'PENDING',
    source: 'PHONE',
    accommodation: 3,
    checkIn: '2026-12-27',
    nights: 2,
    adults: 1,
    amount: null,
    email: false,
  },
  {
    firstName: 'Claire',
    lastName: 'Dubois',
    status: 'CONFIRMED',
    source: 'BOOKING',
    accommodation: 1,
    checkIn: '2026-12-12',
    nights: 4,
    adults: 2,
    amount: 340000,
    extras: true,
  },
  {
    firstName: 'Ibrahima',
    lastName: 'Sow',
    status: 'CONFIRMED',
    source: 'WEBSITE',
    accommodation: 2,
    checkIn: '2026-12-14',
    nights: 2,
    adults: 2,
    roomCount: 2,
    amount: 520000,
  },
  {
    firstName: null,
    lastName: 'Ndiaye',
    status: 'CONFIRMED',
    source: 'WALK_IN',
    accommodation: 3,
    checkIn: '2026-12-10',
    nights: 1,
    adults: 1,
    amount: 45000,
    email: false,
  },
  {
    firstName: 'Khady',
    lastName: 'Faye',
    status: 'DECLINED',
    source: 'WEBSITE',
    accommodation: 2,
    checkIn: '2026-12-20',
    nights: 2,
    adults: 4,
    amount: 260000,
  },
  {
    firstName: 'Paul',
    lastName: 'Laurent',
    status: 'CANCELLED',
    source: 'AIRBNB',
    accommodation: 1,
    checkIn: '2026-12-05',
    nights: 3,
    adults: 2,
    amount: 255000,
  },
  {
    // Demande du site restée sans réponse après son arrivée : passée en EXPIRED par l'API.
    firstName: 'Ibrahima',
    lastName: 'Gaye',
    status: 'EXPIRED',
    source: 'WEBSITE',
    accommodation: 3,
    checkIn: '2026-12-02',
    nights: 2,
    adults: 2,
    amount: 170000,
  },
];

function addDays(iso: string, days: number): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function slugOf(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Fiche complète, comme `GET /admin/reservations/:reference`. */
function detailOf(seed: Seed, index: number) {
  const accommodation = MOCK_ACCOMMODATIONS.find(({ id }) => id === seed.accommodation)!;
  const reference = `RY-${String(1000 + index).padStart(4, '0')}`;
  const isSite = seed.source === 'WEBSITE';
  const email =
    seed.email === false
      ? null
      : `${slugOf(seed.firstName ?? 'client')}.${slugOf(seed.lastName)}@example.com`;
  return {
    id: index + 1,
    reference,
    status: seed.status,
    source: seed.source,
    sourceLabel: SOURCE_LABELS[seed.source],
    guest: {
      id: index + 1,
      firstName: seed.firstName,
      lastName: seed.lastName,
      email,
      phone: '+221 77 000 00 00',
      country: isSite ? 'Sénégal' : null,
    },
    accommodation: {
      id: accommodation.id,
      slug: accommodation.slug,
      nameFr: accommodation.nameFr,
      nameEn: accommodation.nameEn,
      category: accommodation.category,
      photo: accommodation.photo,
    },
    checkIn: seed.checkIn,
    checkOut: addDays(seed.checkIn, seed.nights),
    nights: seed.nights,
    roomCount: seed.roomCount ?? 1,
    adults: seed.adults,
    children: seed.children ?? 0,
    amount: seed.amount,
    createdAt: `2026-12-0${(index % 8) + 1}T09:30:00.000Z`,
    otherSource: null,
    isManual: !isSite,
    language: seed.language ?? 'fr',
    arrivalTime: isSite ? 'Vers 22 h' : null,
    amountIsManual: false,
    calculatedAmount: seed.amount,
    extras: seed.extras
      ? [
          {
            code: 'BREAKFAST',
            nameFr: 'Petit-déjeuner',
            nameEn: 'Breakfast',
            billing: 'PER_NIGHT',
            unitPrice: 5000,
            quantity: seed.nights,
            amount: 5000 * seed.nights,
            onRequest: false,
          },
          {
            code: 'CAR',
            nameFr: 'Voiture avec chauffeur',
            nameEn: 'Car with driver',
            billing: 'PER_DAY',
            unitPrice: null,
            quantity: 2,
            amount: null,
            onRequest: true,
          },
        ]
      : [],
    message: seed.message ?? null,
    internalNote: seed.status === 'CONFIRMED' && !isSite ? 'Acompte reçu par Wave.' : null,
    declineReason: seed.status === 'DECLINED' ? 'CAPACITY_EXCEEDED' : null,
    confirmedAt: seed.status === 'CONFIRMED' ? '2026-12-09T10:00:00.000Z' : null,
    handledBy: null,
    createdBy: null,
    updatedAt: '2026-12-09T10:00:00.000Z',
    availability:
      seed.status === 'PENDING'
        ? seed.conflict
          ? {
              sufficient: false,
              conflicts: [
                {
                  accommodationId: accommodation.id,
                  night: seed.checkIn,
                  requested: 1,
                  available: 0,
                },
              ],
            }
          : { sufficient: true, conflicts: [] }
        : null,
  };
}

export type MockReservation = ReturnType<typeof detailOf>;

/** Réservations de démonstration (plus récentes d'abord, comme l'API). */
export function demoReservations(): MockReservation[] {
  return SEEDS.map(detailOf);
}

/** Beaucoup de réservations (pages, mesures de fluidité). */
export function manyReservations(size: number): MockReservation[] {
  return Array.from({ length: size }, (_, index) => {
    const seed = SEEDS[index % SEEDS.length]!;
    return detailOf(
      { ...seed, lastName: `${seed.lastName}${index}`, checkIn: addDays('2026-12-01', index % 60) },
      index,
    );
  });
}

const STATUSES: Status[] = ['PENDING', 'CONFIRMED', 'DECLINED', 'CANCELLED', 'EXPIRED'];

/** Liste filtrée et paginée, comme `GET /admin/reservations`. */
function listOf(reservations: MockReservation[], params: URLSearchParams) {
  const q = (params.get('q') ?? '').toLowerCase();
  const source = params.get('source');
  const accommodationId = Number(params.get('accommodationId') ?? 0);
  const from = params.get('from');
  const to = params.get('to');
  const base = reservations.filter(
    (item) =>
      (!q ||
        item.reference.toLowerCase().includes(q) ||
        `${item.guest.firstName ?? ''} ${item.guest.lastName}`.toLowerCase().includes(q)) &&
      (!source || item.source === source) &&
      (!accommodationId || item.accommodation.id === accommodationId) &&
      (!from || item.checkOut > from) &&
      (!to || item.checkIn < to),
  );
  const status = params.get('status');
  const filtered = status ? base.filter((item) => item.status === status) : base;
  const page = Number(params.get('page') ?? 1);
  const perPage = Number(params.get('perPage') ?? 10);
  const counts = Object.fromEntries([
    ['ALL', base.length],
    ...STATUSES.map((value) => [value, base.filter((item) => item.status === value).length]),
  ]);
  return {
    page,
    perPage,
    total: filtered.length,
    counts,
    items: filtered.slice((page - 1) * perPage, page * perPage),
  };
}

function preview(item: MockReservation, kind: 'confirm' | 'decline' | 'cancel') {
  const name = item.guest.firstName ?? item.guest.lastName;
  return {
    to: item.guest.email,
    canSend: item.guest.email !== null,
    language: item.language,
    subject: {
      confirm: `Votre séjour au Rysara Hôtel est confirmé (${item.reference})`,
      decline: `Votre demande de réservation ${item.reference} au Rysara Hôtel`,
      cancel: `Annulation de votre réservation ${item.reference} au Rysara Hôtel`,
    }[kind],
    body: {
      confirm: `Bonjour ${name},\n\nNous avons le plaisir de confirmer votre séjour en ${item.accommodation.nameFr}, du ${item.checkIn} au ${item.checkOut}.\n\nÀ très bientôt,\nL'équipe du Rysara Hôtel`,
      decline: `Bonjour ${name},\n\nNous sommes désolés : nous ne pouvons pas accueillir votre demande aux dates choisies.\n\nL'équipe du Rysara Hôtel`,
      cancel: `Bonjour ${name},\n\nVotre réservation ${item.reference} en ${item.accommodation.nameFr}, du ${item.checkIn} au ${item.checkOut}, est annulée.\n\nL'équipe du Rysara Hôtel`,
    }[kind],
  };
}

/** Simule les adresses des réservations (lecture, aperçus, devis). À appeler après mockApi(). */
export async function mockReservations(
  page: Page,
  reservations: MockReservation[] = demoReservations(),
): Promise<void> {
  await serveSitePhotos(page);
  await page.route(API_PATTERN, (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^.*\/api/, '');
    const method = request.method();
    if (method === 'GET' && path === '/admin/reservations') {
      return json(route, 200, listOf(reservations, url.searchParams));
    }
    if (method === 'GET' && path === '/admin/accommodations/options') {
      return json(
        route,
        200,
        MOCK_ACCOMMODATIONS.map(
          ({ id, slug, category, nameFr, isPublished, stock, maxAdults, maxChildren }) => ({
            id,
            slug,
            category,
            nameFr,
            isPublished,
            stock,
            maxAdults,
            maxChildren,
          }),
        ),
      );
    }
    if (method === 'GET' && path === '/extras') {
      return json(route, 200, MOCK_EXTRAS);
    }
    if (method === 'POST' && path === '/reservations/quote') {
      return json(route, 200, { amount: 285000, onQuote: false });
    }
    const match = /^\/admin\/reservations\/(RY-\d+)(\/[a-z-]+)?$/.exec(path);
    const item = match ? reservations.find(({ reference }) => reference === match[1]) : undefined;
    if (match && method === 'GET') {
      if (!item) {
        return json(route, 404, {
          statusCode: 404,
          code: 'RESERVATION_NOT_FOUND',
          message: 'Reservation not found',
        });
      }
      if (match[2] === '/confirmation-preview') {
        return json(route, 200, preview(item, 'confirm'));
      }
      if (match[2] === '/decline-preview') {
        return json(route, 200, preview(item, 'decline'));
      }
      if (match[2] === '/cancel-preview') {
        return json(route, 200, preview(item, 'cancel'));
      }
      if (!match[2]) {
        return json(route, 200, item);
      }
    }
    return route.fallback();
  });
}
