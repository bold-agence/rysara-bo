import { AccommodationsApi } from '../core/accommodations/accommodations-api';
import {
  AdminAccommodation,
  AdminAmenity,
  AdminPhoto,
  IconDefinition,
} from '../core/accommodations/accommodations.model';

export function testPhoto(id: number, overrides: Partial<AdminPhoto> = {}): AdminPhoto {
  return {
    id,
    path: `/assets/test/photo-${id}.webp`,
    altFr: null,
    altEn: null,
    displayOrder: id,
    isCover: false,
    ...overrides,
  };
}

export function testAmenity(id: number, overrides: Partial<AdminAmenity> = {}): AdminAmenity {
  return {
    id,
    labelFr: `Équipement ${id}`,
    labelEn: `Amenity ${id}`,
    icon: null,
    displayOrder: id,
    ...overrides,
  };
}

/** « Chambre Jardin » : chambre en ligne, 4 chambres, 3 photos (la 10 principale), 2 équipements. */
export function testRoom(overrides: Partial<AdminAccommodation> = {}): AdminAccommodation {
  return {
    id: 1,
    slug: 'chambre-jardin',
    category: 'ROOM',
    displayOrder: 1,
    isPublished: true,
    nameFr: 'Chambre Jardin',
    nameEn: 'Garden Room',
    introFr: 'Une chambre calme.',
    introEn: 'A quiet room.',
    descriptionFr: 'Description de la chambre.',
    descriptionEn: 'Room description.',
    viewFr: 'Vue sur le jardin',
    viewEn: 'Garden view',
    bedFr: '1 lit King size',
    bedEn: '1 king-size bed',
    surfaceArea: 20,
    maxAdults: 2,
    maxChildren: 1,
    stock: 4,
    minimumNights: 1,
    nightlyRate: 132500,
    oneWeekRate: null,
    twoWeeksRate: null,
    threeWeeksRate: null,
    oneMonthRate: null,
    createdAt: '2026-12-01T09:00:00.000Z',
    updatedAt: '2026-12-01T09:00:00.000Z',
    photos: [testPhoto(10, { isCover: true }), testPhoto(11), testPhoto(12)],
    amenities: [testAmenity(1, { icon: 'wifi' }), testAmenity(2)],
    ...overrides,
  };
}

/** « Studio Baobab » : studio masqué, forfaits à la semaine, une photo. */
export function testStudio(overrides: Partial<AdminAccommodation> = {}): AdminAccommodation {
  return testRoom({
    id: 2,
    slug: 'studio-baobab',
    category: 'STUDIO',
    displayOrder: 2,
    isPublished: false,
    nameFr: 'Studio Baobab',
    nameEn: 'Baobab Studio',
    bedFr: '2 chambres',
    bedEn: '2 bedrooms',
    surfaceArea: 58,
    stock: 1,
    minimumNights: 7,
    nightlyRate: null,
    oneWeekRate: 540000,
    twoWeeksRate: 1000000,
    threeWeeksRate: 1410000,
    oneMonthRate: 1600000,
    photos: [testPhoto(20)],
    amenities: [],
    ...overrides,
  });
}

/** Catalogue d'icônes : deux icônes sûres et une refusée (balise script). */
export const TEST_ICONS: IconDefinition[] = [
  {
    code: 'star',
    label: 'Étoile',
    svg: '<path d="M12 3l2.6 5.6 6 .7-4.5 4 1.2 6L12 16.4 6.7 19.3l1.2-6-4.5-4 6-.7z"/>',
  },
  {
    code: 'wifi',
    label: 'Wi-Fi',
    svg: '<path d="M2 9a15 15 0 0 1 20 0"/><circle cx="12" cy="19" r="1"/>',
  },
  { code: 'bad', label: 'Refusée', svg: '<script>alert(1)</script>' },
];

/** Fausse API des hébergements : chaque méthode est un vi.fn() à régler dans le test. */
export function fakeAccommodationsApi() {
  return {
    list: vi.fn<AccommodationsApi['list']>(() => Promise.resolve([testRoom(), testStudio()])),
    get: vi.fn<AccommodationsApi['get']>((id) =>
      Promise.resolve(id === 2 ? testStudio() : testRoom()),
    ),
    reorder: vi.fn<AccommodationsApi['reorder']>(),
    updateContent: vi.fn<AccommodationsApi['updateContent']>(),
    updateAmenities: vi.fn<AccommodationsApi['updateAmenities']>(),
    updatePricing: vi.fn<AccommodationsApi['updatePricing']>(),
    setVisibility: vi.fn<AccommodationsApi['setVisibility']>(),
    updatePhoto: vi.fn<AccommodationsApi['updatePhoto']>(),
    removePhoto: vi.fn<AccommodationsApi['removePhoto']>(),
    reorderPhotos: vi.fn<AccommodationsApi['reorderPhotos']>(),
    icons: vi.fn<AccommodationsApi['icons']>(() => Promise.resolve(TEST_ICONS)),
  };
}
