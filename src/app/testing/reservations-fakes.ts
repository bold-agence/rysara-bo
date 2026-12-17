import { ReservationsApi } from '../core/reservations/reservations-api';
import {
  AccommodationOption,
  MailPreview,
  PublicExtra,
  ReservationDetail,
  ReservationList,
  ReservationListItem,
} from '../core/reservations/reservations.model';

/** Hébergements de test (même forme que `GET /admin/accommodations/options`). */
export const TEST_ACCOMMODATIONS: AccommodationOption[] = [
  {
    id: 1,
    slug: 'chambre-jardin',
    category: 'ROOM',
    nameFr: 'Chambre Jardin',
    isPublished: true,
    stock: 4,
    maxAdults: 2,
    maxChildren: 1,
  },
  {
    id: 2,
    slug: 'suite-terrasse',
    category: 'ROOM',
    nameFr: 'Suite Terrasse',
    isPublished: true,
    stock: 1,
    maxAdults: 3,
    maxChildren: 0,
  },
  {
    id: 3,
    slug: 'bungalow-ancien',
    category: 'ROOM',
    nameFr: 'Bungalow ancien',
    isPublished: false,
    stock: 2,
    maxAdults: 2,
    maxChildren: 2,
  },
];

/** Services en ligne de test (même forme que `GET /extras`). */
export const TEST_EXTRAS: PublicExtra[] = [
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

/** Ligne de liste (données inventées, @example.com). */
export function testListItem(overrides: Partial<ReservationListItem> = {}): ReservationListItem {
  return {
    id: 1,
    reference: 'RY-0001',
    status: 'PENDING',
    source: 'WEBSITE',
    sourceLabel: 'Site',
    guest: {
      id: 4,
      firstName: 'Aminata',
      lastName: 'Diop',
      email: 'aminata.diop@example.com',
      phone: '+221 70 000 00 00',
    },
    accommodation: {
      id: 1,
      slug: 'chambre-jardin',
      nameFr: 'Chambre Jardin',
      photo: {
        path: '/assets/rooms/chambre-jardin.webp',
        altFr: 'Chambre Jardin, lit double',
        altEn: 'Garden Room, double bed',
      },
    },
    checkIn: '2026-12-12',
    checkOut: '2026-12-15',
    nights: 3,
    roomCount: 1,
    adults: 2,
    children: 0,
    amount: 135000,
    createdAt: '2026-12-08T09:30:00.000Z',
    ...overrides,
  };
}

/** Fiche complète (données inventées, @example.com). */
export function testDetail(overrides: Partial<ReservationDetail> = {}): ReservationDetail {
  const item = testListItem(overrides);
  return {
    ...item,
    guest: { ...item.guest, country: 'SN' },
    accommodation: {
      ...item.accommodation,
      nameEn: 'Garden Room',
      category: 'ROOM',
    },
    otherSource: null,
    isManual: item.source !== 'WEBSITE',
    language: 'fr',
    arrivalTime: null,
    amountIsManual: false,
    calculatedAmount: item.amount,
    extras: [],
    message: null,
    internalNote: null,
    declineReason: null,
    confirmedAt: null,
    handledBy: null,
    createdBy: null,
    updatedAt: '2026-12-08T09:30:00.000Z',
    availability: item.status === 'PENDING' ? { sufficient: true, conflicts: [] } : null,
    ...overrides,
  } as ReservationDetail;
}

export function testList(
  items: ReservationListItem[] = [testListItem()],
  overrides: Partial<ReservationList> = {},
): ReservationList {
  return {
    page: 1,
    perPage: 10,
    total: items.length,
    counts: {
      ALL: items.length,
      PENDING: items.length,
      CONFIRMED: 0,
      DECLINED: 0,
      CANCELLED: 0,
      EXPIRED: 0,
    },
    items,
    ...overrides,
  };
}

export function testPreview(overrides: Partial<MailPreview> = {}): MailPreview {
  return {
    to: 'aminata.diop@example.com',
    canSend: true,
    language: 'fr',
    subject: 'Votre réservation RY-0001 est confirmée',
    body: 'Bonjour Aminata,\n\nVotre séjour est confirmé.',
    ...overrides,
  };
}

/** Fausse API des réservations : chaque méthode est un vi.fn() à régler dans le test. */
export function fakeReservationsApi() {
  return {
    list: vi.fn<ReservationsApi['list']>(),
    get: vi.fn<ReservationsApi['get']>(),
    create: vi.fn<ReservationsApi['create']>(),
    update: vi.fn<ReservationsApi['update']>(),
    updateExtras: vi.fn<ReservationsApi['updateExtras']>(),
    updateNote: vi.fn<ReservationsApi['updateNote']>(),
    confirmationPreview: vi.fn<ReservationsApi['confirmationPreview']>(),
    declinePreview: vi.fn<ReservationsApi['declinePreview']>(),
    cancellationPreview: vi.fn<ReservationsApi['cancellationPreview']>(),
    confirm: vi.fn<ReservationsApi['confirm']>(),
    decline: vi.fn<ReservationsApi['decline']>(),
    cancel: vi.fn<ReservationsApi['cancel']>(),
    resetToPending: vi.fn<ReservationsApi['resetToPending']>(),
    remove: vi.fn<ReservationsApi['remove']>().mockResolvedValue(undefined),
    accommodationOptions: vi
      .fn<ReservationsApi['accommodationOptions']>()
      .mockResolvedValue(TEST_ACCOMMODATIONS),
    publicExtras: vi.fn<ReservationsApi['publicExtras']>().mockResolvedValue(TEST_EXTRAS),
    quote: vi.fn<ReservationsApi['quote']>(),
    blockMaintenance: vi.fn<ReservationsApi['blockMaintenance']>().mockResolvedValue(undefined),
  };
}

/** Session de test des écrans de réservations : `permissions` de la personne connectée. */
export function fakeReservationSession(permissions: readonly string[]) {
  return {
    can: (...codes: string[]) => codes.some((code) => permissions.includes(code)),
    reloadProfile: vi.fn(() => Promise.resolve(null)),
  };
}

/** Pastilles du menu : seul le rechargement après une action compte ici. */
export function fakeBadges() {
  return { load: vi.fn(() => Promise.resolve()), count: () => null, badges: () => null };
}
