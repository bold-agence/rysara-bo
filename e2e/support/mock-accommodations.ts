/**
 * Hébergements simulés pour les captures, le balayage des largeurs et les mesures de fluidité :
 * liste, fiche, ordre, textes, équipements, tarifs, photos existantes, visibilité, catalogue
 * d'icônes. Les 8 hébergements reprennent les noms et les prix du template ; les prix sont écrits
 * ici comme l'API les renverrait (le back-office n'en calcule aucun).
 *
 * Les photos sont des chemins `/assets/…` du site public : `serveSitePhotos()` les sert depuis les
 * images du template, sans aucun appel vers un vrai domaine.
 *
 * S'ajoute à mockApi() : les autres adresses restent traitées par lui.
 */
import { Page } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { API_PATTERN, MockUser, json } from './mock-api';
import { E2E, TEST_SITE_URL } from './env';

const ALL = ['accommodations.content', 'accommodations.pricing', 'accommodations.visibility'];

/** Réception : modifie tout le module. */
export const ACCOMMODATIONS_EDITOR: MockUser & { id: number } = {
  id: 7,
  firstName: 'Khady',
  lastName: 'Sow',
  email: 'khady.sow@example.com',
  permissions: ALL,
};

/** Prix, stock et capacités seulement. */
export const PRICING_ONLY: MockUser & { id: number } = {
  id: 8,
  firstName: 'Moussa',
  lastName: 'Diallo',
  email: 'moussa.diallo@example.com',
  permissions: ['accommodations.pricing'],
};

interface Photo {
  id: number;
  path: string;
  altFr: string | null;
  altEn: string | null;
  displayOrder: number;
  isCover: boolean;
}

interface Amenity {
  id: number;
  labelFr: string;
  labelEn: string;
  icon: string | null;
  displayOrder: number;
}

export interface MockAccommodation {
  id: number;
  slug: string;
  category: 'ROOM' | 'STUDIO';
  displayOrder: number;
  isPublished: boolean;
  nameFr: string;
  nameEn: string;
  introFr: string;
  introEn: string;
  descriptionFr: string;
  descriptionEn: string;
  viewFr: string;
  viewEn: string;
  bedFr: string;
  bedEn: string;
  surfaceArea: number;
  maxAdults: number;
  maxChildren: number;
  stock: number;
  minimumNights: number;
  nightlyRate: number | null;
  oneWeekRate: number | null;
  twoWeeksRate: number | null;
  threeWeeksRate: number | null;
  oneMonthRate: number | null;
  createdAt: string;
  updatedAt: string;
  photos: Photo[];
  amenities: Amenity[];
}

/** Image du template pour un hébergement qui n'a pas la sienne. */
const IMAGES: Readonly<Record<string, string>> = { 'studio-ella': 'chambre-plateau' };
const GALLERY = ['salle-de-bain', 'terrasse', 'petit-dejeuner', 'reception', 'facade'];
const AMENITIES: [string, string, string | null][] = [
  ['Climatisation', 'Air conditioning', 'snow'],
  ['Wi-Fi haut débit', 'High-speed Wi-Fi', 'wifi'],
  ['Salle de bain avec douche à l’italienne', 'Bathroom with walk-in shower', 'shower'],
  ['Plateau de courtoisie thé et café', 'Tea and coffee tray', null],
  ['Service de chambre', 'Room service', 'bell'],
];

let nextId = 100;

function accommodation(
  index: number,
  slug: string,
  names: [string, string],
  room: { surface: number; adults: number; children: number; stock: number; bed: [string, string] },
  rates: { nightly?: number; packages?: [number, number, number, number] },
  view: [string, string],
): MockAccommodation {
  const isStudio = rates.packages !== undefined;
  const id = index + 1;
  const [nameFr, nameEn] = names;
  return {
    id,
    slug,
    category: isStudio ? 'STUDIO' : 'ROOM',
    displayOrder: id,
    isPublished: true,
    nameFr,
    nameEn,
    introFr: `${nameFr} : ${room.surface} m², ${room.bed[0].toLowerCase()}, ${view[0].toLowerCase()}.`,
    introEn: `${nameEn}: ${room.surface} m², ${room.bed[1]}, ${view[1].toLowerCase()}.`,
    descriptionFr:
      'Décorée dans des tons chauds et boisés, elle offre un cadre apaisant pour se reposer après une journée à Dakar.',
    descriptionEn:
      'Decorated in warm, woody tones, it offers a soothing setting to rest after a day in Dakar.',
    viewFr: view[0],
    viewEn: view[1],
    bedFr: room.bed[0],
    bedEn: room.bed[1],
    surfaceArea: room.surface,
    maxAdults: room.adults,
    maxChildren: room.children,
    stock: room.stock,
    minimumNights: isStudio ? 7 : 1,
    nightlyRate: rates.nightly ?? null,
    oneWeekRate: rates.packages?.[0] ?? null,
    twoWeeksRate: rates.packages?.[1] ?? null,
    threeWeeksRate: rates.packages?.[2] ?? null,
    oneMonthRate: rates.packages?.[3] ?? null,
    createdAt: '2026-11-02T09:00:00.000Z',
    updatedAt: '2026-12-01T09:00:00.000Z',
    photos: [IMAGES[slug] ?? slug, ...GALLERY].map((file, position) => ({
      id: nextId++,
      path: `/assets/${file}.webp`,
      altFr: position === 0 ? `${nameFr}, vue d’ensemble` : null,
      altEn: position === 0 ? `${nameEn}, overview` : null,
      displayOrder: position + 1,
      isCover: position === 0,
    })),
    amenities: AMENITIES.map(([labelFr, labelEn, icon], position) => ({
      id: nextId++,
      labelFr,
      labelEn,
      icon,
      displayOrder: position + 1,
    })),
  };
}

/** Les 8 hébergements du template ; le Studio Romy est masqué. */
export function demoAccommodations(): MockAccommodation[] {
  nextId = 100;
  const king: [string, string] = ['1 lit King size', '1 king-size bed'];
  const list = [
    accommodation(
      0,
      'chambre-standard',
      ['Chambre Standard', 'Standard Room'],
      { surface: 20, adults: 2, children: 0, stock: 4, bed: king },
      { nightly: 132500 },
      ['Vue sur le jardin', 'Garden view'],
    ),
    accommodation(
      1,
      'chambre-superieure',
      ['Chambre Supérieure', 'Superior Room'],
      { surface: 30, adults: 2, children: 0, stock: 4, bed: king },
      { nightly: 142500 },
      ['Vue sur la mer', 'Sea view'],
    ),
    accommodation(
      2,
      'chambre-deluxe',
      ['Chambre Deluxe', 'Deluxe Room'],
      { surface: 30, adults: 2, children: 1, stock: 4, bed: king },
      { nightly: 152500 },
      ['Vue sur la ville', 'City view'],
    ),
    accommodation(
      3,
      'suite-junior',
      ['Suite Junior', 'Junior Suite'],
      { surface: 35, adults: 2, children: 1, stock: 4, bed: king },
      { nightly: 160000 },
      ['Vue sur le jardin', 'Garden view'],
    ),
    accommodation(
      4,
      'studio-ella',
      ['Studio Ella', 'Studio Ella'],
      { surface: 58, adults: 2, children: 1, stock: 1, bed: ['2 chambres', '2 bedrooms'] },
      { packages: [540000, 1000000, 1410000, 1600000] },
      ['Vue sur le jardin', 'Garden view'],
    ),
    accommodation(
      5,
      'studio-imran',
      ['Studio Imran', 'Studio Imran'],
      { surface: 85, adults: 2, children: 1, stock: 1, bed: ['3 chambres', '3 bedrooms'] },
      { packages: [700000, 1300000, 1800000, 1900000] },
      ['Vue sur le jardin', 'Garden view'],
    ),
    accommodation(
      6,
      'studio-sheeran',
      ['Studio Sheeran', 'Studio Sheeran'],
      { surface: 56, adults: 2, children: 1, stock: 1, bed: ['3 chambres', '3 bedrooms'] },
      { packages: [520000, 960000, 1350000, 1500000] },
      ['Vue sur le jardin', 'Garden view'],
    ),
    accommodation(
      7,
      'studio-romy',
      ['Studio Romy', 'Studio Romy'],
      { surface: 59, adults: 2, children: 1, stock: 1, bed: ['2 chambres', '2 bedrooms'] },
      { packages: [620000, 1140000, 1590000, 1700000] },
      ['Vue sur le jardin', 'Garden view'],
    ),
  ];
  list[7]!.isPublished = false;
  return list;
}

/** Hébergements aux textes très longs (balayage des largeurs). */
export function longAccommodations(): MockAccommodation[] {
  return demoAccommodations().map((item) => ({
    ...item,
    nameFr: `${item.nameFr} avec un nom vraiment très long pour la carte`,
    bedFr: 'Deux lits King size et un canapé-lit pour les enfants',
    amenities: [
      ...item.amenities,
      {
        id: 999,
        labelFr: 'Équipement-au-libellé-sans-espace-qui-ne-se-coupe-jamais-nulle-part',
        labelEn: 'Amenity-with-a-label-without-any-space-that-never-breaks-anywhere',
        icon: null,
        displayOrder: 99,
      },
    ],
  }));
}

/** Catalogue d'icônes (dessins simples, seulement des <path> et des <circle>). */
const ICONS = [
  {
    code: 'star',
    label: 'Étoile',
    svg: '<path d="M12 3l2.6 5.6 6 .7-4.5 4 1.2 6L12 16.4 6.7 19.3l1.2-6-4.5-4 6-.7z"/>',
  },
  {
    code: 'wifi',
    label: 'Wi-Fi',
    svg: '<path d="M2 9a15 15 0 0 1 20 0"/><path d="M5.5 12.5a10 10 0 0 1 13 0"/><circle cx="12" cy="18" r="1"/>',
  },
  { code: 'snow', label: 'Climatisation', svg: '<path d="M12 2v20M4 6l16 12M20 6 4 18"/>' },
  {
    code: 'shower',
    label: 'Douche',
    svg: '<path d="M4 20V8a4 4 0 0 1 8 0"/><path d="M10 12h6"/><circle cx="13" cy="16" r=".6"/><circle cx="16" cy="18" r=".6"/>',
  },
  { code: 'bell', label: 'Service', svg: '<path d="M4 17h16M6 17a6 6 0 0 1 12 0M12 7v2"/>' },
  {
    code: 'coffee',
    label: 'Café',
    svg: '<path d="M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 11h2a2 2 0 0 1 0 4h-2"/>',
  },
];

function error(code: string, status: number, fields?: Record<string, string>) {
  return { statusCode: status, code, message: code, ...(fields ? { errors: fields } : {}) };
}

/**
 * Simule `/admin/accommodations` et `/icons` sur la liste `state` (modifiée en place, comme
 * l'API) ; mêmes règles que l'API pour les forfaits, la dernière photo et la mise en ligne.
 */
export async function mockAccommodations(
  page: Page,
  state: MockAccommodation[] = demoAccommodations(),
): Promise<void> {
  const sorted = () => [...state].sort((a, b) => a.displayOrder - b.displayOrder);
  await page.route(API_PATTERN, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace(/^.*\/api/, '');
    const method = request.method();
    const body = (method === 'GET' || method === 'DELETE' ? {} : request.postDataJSON()) as Record<
      string,
      unknown
    >;

    if (method === 'GET' && path === '/icons') {
      return json(route, 200, ICONS);
    }
    if (method === 'GET' && path === '/admin/accommodations') {
      return json(route, 200, sorted());
    }
    if (method === 'PUT' && path === '/admin/accommodations/order') {
      (body['ids'] as number[]).forEach((id, index) => {
        const item = state.find((candidate) => candidate.id === id);
        if (item) {
          item.displayOrder = index + 1;
        }
      });
      return json(route, 200, sorted());
    }
    const match = /^\/admin\/accommodations\/(\d+)(\/.*)?$/.exec(path);
    const item = match ? state.find(({ id }) => id === Number(match[1])) : undefined;
    if (!match || path.startsWith('/admin/accommodations/options')) {
      return route.fallback();
    }
    if (!item) {
      return json(route, 404, error('ACCOMMODATION_NOT_FOUND', 404));
    }
    const rest = match[2] ?? '';
    if (method === 'GET' && rest === '') {
      return json(route, 200, item);
    }
    if (method === 'PATCH' && (rest === '/content' || rest === '/pricing')) {
      if (rest === '/pricing' && item.category === 'STUDIO') {
        const merged = ['oneWeekRate', 'twoWeeksRate', 'threeWeeksRate', 'oneMonthRate'].map(
          (field) => Number(body[field] ?? item[field as keyof MockAccommodation]),
        );
        const wrong = merged.findIndex((value, index) => index > 0 && value <= merged[index - 1]!);
        if (wrong > 0) {
          const field = ['oneWeekRate', 'twoWeeksRate', 'threeWeeksRate', 'oneMonthRate'][wrong]!;
          return json(
            route,
            400,
            error('VALIDATION_FAILED', 400, { [field]: 'RATES_NOT_INCREASING' }),
          );
        }
      }
      Object.assign(item, body);
      return json(route, 200, item);
    }
    if (method === 'PUT' && rest === '/amenities') {
      item.amenities = (body['amenities'] as Omit<Amenity, 'id' | 'displayOrder'>[]).map(
        (amenity, index) => ({ ...amenity, id: nextId++, displayOrder: index + 1 }),
      );
      return json(route, 200, item);
    }
    if (method === 'PATCH' && rest === '/visibility') {
      if (body['isPublished'] === true && !item.photos.length) {
        return json(route, 409, error('ACCOMMODATION_INCOMPLETE', 409));
      }
      item.isPublished = body['isPublished'] === true;
      return json(route, 200, item);
    }
    if (method === 'PUT' && rest === '/photos/order') {
      const ids = body['ids'] as number[];
      item.photos = ids.map((id, index) => ({
        ...item.photos.find((photo) => photo.id === id)!,
        displayOrder: index + 1,
      }));
      return json(route, 200, item);
    }
    const photo = /^\/photos\/(\d+)$/.exec(rest);
    if (photo) {
      const photoId = Number(photo[1]);
      const target = item.photos.find(({ id }) => id === photoId);
      if (!target) {
        return json(route, 404, error('PHOTO_NOT_FOUND', 404));
      }
      if (method === 'DELETE') {
        if (item.isPublished && item.photos.length === 1) {
          return json(route, 409, error('ACCOMMODATION_INCOMPLETE', 409));
        }
        item.photos = item.photos
          .filter(({ id }) => id !== photoId)
          .map((rest, index) => ({ ...rest, displayOrder: index + 1 }));
        return json(route, 200, item);
      }
      if (method === 'PATCH') {
        if (body['isCover'] === true) {
          item.photos.forEach((candidate) => (candidate.isCover = false));
        }
        Object.assign(target, body);
        return json(route, 200, item);
      }
    }
    return route.fallback();
  });
}

/**
 * Photos du site public (`TEST_SITE_URL/assets/…`) servies depuis les images du template : aucun
 * appel vers un vrai domaine ; une image absente répond 404.
 */
export async function serveSitePhotos(page: Page): Promise<void> {
  await page.route(`${TEST_SITE_URL}/assets/**`, (route) => {
    const name = new URL(route.request().url()).pathname.replace(/^\/assets\//, '');
    const file = join(E2E.templateDir, 'assets', ...name.split('/'));
    return /^[\w./-]+$/.test(name) && !name.includes('..') && existsSync(file)
      ? route.fulfill({ status: 200, contentType: 'image/webp', body: readFileSync(file) })
      : route.fulfill({ status: 404, body: '' });
  });
}
