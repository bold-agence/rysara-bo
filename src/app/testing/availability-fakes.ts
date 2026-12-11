import { AvailabilityApi } from '../core/availability/availability-api';
import { addDays } from '../core/availability/availability-dates';
import {
  AvailabilityGrid,
  BatchDetail,
  GridAccommodation,
  NightCell,
} from '../core/availability/availability.model';

/** Aujourd'hui des tests (comme le renverrait l'API). */
export const TEST_TODAY = '2026-12-11';

export const TEST_SOURCES: AvailabilityGrid['sources'] = [
  { code: 'BOOKING', label: 'Booking.com' },
  { code: 'AIRBNB', label: 'Airbnb' },
  { code: 'WHATSAPP', label: 'WhatsApp' },
  { code: 'PHONE', label: 'Téléphone' },
  { code: 'OTHER', label: 'Autre' },
];

export const TEST_REASONS: AvailabilityGrid['reasons'] = [
  { code: 'WORKS', label: 'Travaux' },
  { code: 'UPKEEP', label: 'Entretien' },
  { code: 'CLOSURE', label: 'Fermeture' },
  { code: 'OTHER', label: 'Autre' },
];

/** Une nuit libre (stock de 4 par défaut), à modifier. */
export function testCell(night: string, overrides: Partial<NightCell> = {}): NightCell {
  return {
    night,
    freeRooms: 4,
    booked: 0,
    pending: 0,
    soldElsewhere: 0,
    maintenance: 0,
    closed: false,
    overbooked: false,
    entries: [],
    ...overrides,
  };
}

/**
 * Grille de test : « Chambre Jardin » (4 chambres, prix par nuit) et « Studio Baobab » (studio,
 * sans prix par nuit), `count` nuits libres à partir de `from` ; `cell` règle une nuit.
 */
export function testGrid(
  options: {
    from?: string;
    count?: number;
    today?: string;
    cell?: (accommodationId: number, night: string) => Partial<NightCell> | undefined;
  } = {},
): AvailabilityGrid {
  const from = options.from ?? TEST_TODAY;
  const count = options.count ?? 30;
  const nights = Array.from({ length: count }, (_, index) => addDays(from, index));
  const row = (base: Omit<GridAccommodation, 'nights'>): GridAccommodation => ({
    ...base,
    nights: nights.map((night) =>
      testCell(night, {
        freeRooms: base.stock,
        ...(options.cell?.(base.id, night) ?? {}),
      }),
    ),
  });
  return {
    from,
    to: addDays(from, count),
    today: options.today ?? TEST_TODAY,
    sources: TEST_SOURCES,
    reasons: TEST_REASONS,
    accommodations: [
      row({
        id: 1,
        slug: 'chambre-jardin',
        nameFr: 'Chambre Jardin',
        category: 'ROOM',
        stock: 4,
        nightlyRate: 132500,
        isPublished: true,
      }),
      row({
        id: 2,
        slug: 'studio-baobab',
        nameFr: 'Studio Baobab',
        category: 'STUDIO',
        stock: 1,
        nightlyRate: null,
        isPublished: true,
      }),
    ],
  };
}

/** Indisponibilité de test (travaux à venir sur la Chambre Jardin). */
export function testBatch(overrides: Partial<BatchDetail> = {}): BatchDetail {
  return {
    batchId: '9b0c3c1e-0000-4000-8000-000000000001',
    type: 'MAINTENANCE',
    status: 'UPCOMING',
    from: '2026-12-20',
    to: '2026-12-23',
    nightCount: 3,
    quantity: 2,
    source: null,
    otherSource: null,
    reason: 'WORKS',
    note: 'Peinture',
    accommodations: [{ id: 1, slug: 'chambre-jardin', nameFr: 'Chambre Jardin' }],
    createdAt: '2026-12-01T09:00:00.000Z',
    createdBy: { id: 1, firstName: 'Awa', lastName: 'Ndiaye' },
    nights: [],
    ...overrides,
  };
}

/** Fausse API des disponibilités : chaque méthode est un vi.fn() à régler dans le test. */
export function fakeAvailabilityApi() {
  return {
    grid: vi.fn<AvailabilityApi['grid']>((from, to) =>
      Promise.resolve(
        testGrid({
          from,
          count: Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000),
        }),
      ),
    ),
    change: vi.fn<AvailabilityApi['change']>(),
    batch: vi.fn<AvailabilityApi['batch']>(),
    updateBatch: vi.fn<AvailabilityApi['updateBatch']>(),
    removeBatch: vi.fn<AvailabilityApi['removeBatch']>().mockResolvedValue(undefined),
  };
}
