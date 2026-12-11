/**
 * Services simulés pour les captures, le balayage des largeurs et les mesures de fluidité : liste,
 * ajout, modification, ordre, visibilité, suppression (refusée pour un service déjà réservé). Les
 * 6 services reprennent les noms et les prix du template ; les prix sont écrits ici comme l'API
 * les renverrait (le back-office n'en calcule aucun).
 *
 * S'ajoute à mockApi() : les autres adresses restent traitées par lui.
 */
import { Page } from '@playwright/test';
import { API_PATTERN, MockUser, json } from './mock-api';

/** Personne qui gère les services (extras.manage seulement). */
export const EXTRAS_MANAGER: MockUser & { id: number } = {
  id: 9,
  firstName: 'Awa',
  lastName: 'Ndiaye',
  email: 'awa.ndiaye@example.com',
  permissions: ['extras.manage'],
};

export interface MockExtra {
  id: number;
  code: string;
  displayOrder: number;
  isPublished: boolean;
  nameFr: string;
  nameEn: string;
  descriptionFr: string;
  descriptionEn: string;
  price: number | null;
  billing: 'FLAT' | 'PER_NIGHT' | 'PER_DAY';
  onRequest: boolean;
  createdAt: string;
  updatedAt: string;
  /** Simulation seulement : le service figure dans une réservation (suppression refusée). */
  inUse?: boolean;
}

const DATE = '2026-01-05T10:00:00.000Z';

function extra(
  id: number,
  fields: Omit<MockExtra, 'id' | 'displayOrder' | 'createdAt' | 'updatedAt'>,
): MockExtra {
  return { id, displayOrder: id, createdAt: DATE, updatedAt: DATE, ...fields };
}

/** Les services du template ; « Voiture avec chauffeur » figure dans une réservation. */
export function demoExtras(): MockExtra[] {
  return [
    extra(1, {
      code: 'transfert-aeroport-hotel',
      isPublished: true,
      nameFr: 'Transfert aéroport → hôtel',
      nameEn: 'Airport → hotel transfer',
      descriptionFr: "Accueil à l'aéroport AIBD à votre arrivée",
      descriptionEn: 'Pick-up at AIBD airport on arrival',
      price: 35000,
      billing: 'FLAT',
      onRequest: false,
    }),
    extra(2, {
      code: 'voiture-avec-chauffeur',
      isPublished: true,
      nameFr: 'Voiture avec chauffeur',
      nameEn: 'Car with driver',
      descriptionFr: 'Dans Dakar, à la journée',
      descriptionEn: 'Within Dakar, by the day',
      price: 25000,
      billing: 'PER_DAY',
      onRequest: false,
      inUse: true,
    }),
    extra(3, {
      code: 'lit-supplementaire',
      isPublished: true,
      nameFr: 'Lit supplémentaire',
      nameEn: 'Extra bed',
      descriptionFr: 'Installé dans votre hébergement',
      descriptionEn: 'Set up in your accommodation',
      price: 25000,
      billing: 'PER_NIGHT',
      onRequest: false,
    }),
    extra(4, {
      code: 'pressing',
      isPublished: true,
      nameFr: 'Pressing',
      nameEn: 'Laundry service',
      descriptionFr: 'Lavage et repassage de vos vêtements',
      descriptionEn: 'Washing and ironing of your clothes',
      price: null,
      billing: 'FLAT',
      onRequest: true,
    }),
    extra(5, {
      code: 'demi-pension',
      isPublished: true,
      nameFr: 'Demi-pension',
      nameEn: 'Half board',
      descriptionFr: 'Petit-déjeuner et un repas par jour, en général le dîner',
      descriptionEn: 'Breakfast and one meal a day, usually dinner',
      price: null,
      billing: 'FLAT',
      onRequest: true,
    }),
    extra(6, {
      code: 'pension-complete',
      isPublished: false,
      nameFr: 'Pension complète',
      nameEn: 'Full board',
      descriptionFr: 'Petit-déjeuner, déjeuner et dîner',
      descriptionEn: 'Breakfast, lunch and dinner',
      price: null,
      billing: 'FLAT',
      onRequest: true,
    }),
  ];
}

/**
 * Services aux textes très longs et aux prix les plus larges (balayage des largeurs) : le nom ne
 * doit jamais chevaucher le prix, de 320 à 2560 px.
 */
export function longExtras(): MockExtra[] {
  return demoExtras().map((item, index) => ({
    ...item,
    isPublished: true,
    nameFr:
      index === 0
        ? 'Transfert-aéroport-hôtel-au-nom-sans-espace-qui-ne-se-coupe-jamais-nulle-part'
        : `${item.nameFr} avec un nom vraiment très long pour la ligne du service`,
    descriptionFr: `${item.descriptionFr}, avec une précision longue qui remplit toute la ligne`,
    price: item.onRequest ? null : 100_000_000,
  }));
}

function error(code: string, status: number, fields?: Record<string, string>) {
  return { statusCode: status, code, message: code, ...(fields ? { errors: fields } : {}) };
}

/** Champs renvoyés par l'API (sans le marqueur de simulation). */
function view(item: MockExtra): Omit<MockExtra, 'inUse'> {
  const copy: Partial<MockExtra> = { ...item };
  delete copy.inUse;
  return copy as Omit<MockExtra, 'inUse'>;
}

/**
 * Simule `/admin/extras` et `/extras` sur la liste `state` (modifiée en place, comme l'API) ; mêmes
 * règles que l'API : service créé masqué et ajouté en fin de liste, 50 au plus, prix interdit
 * « sur demande », suppression refusée (EXTRA_IN_USE) pour un service déjà réservé.
 */
export async function mockExtras(page: Page, state: MockExtra[] = demoExtras()): Promise<void> {
  const sorted = () => [...state].sort((a, b) => a.displayOrder - b.displayOrder);
  let nextId = Math.max(0, ...state.map(({ id }) => id)) + 1;
  await page.route(API_PATTERN, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace(/^.*\/api/, '');
    const method = request.method();
    const body = (method === 'GET' || method === 'DELETE' ? {} : request.postDataJSON()) as Record<
      string,
      unknown
    >;

    if (method === 'GET' && path === '/extras') {
      return json(
        route,
        200,
        sorted()
          .filter(({ isPublished }) => isPublished)
          .map((item) => ({
            code: item.code,
            name: { fr: item.nameFr, en: item.nameEn },
            description: { fr: item.descriptionFr, en: item.descriptionEn },
            price: item.price,
            billing: item.billing,
            onRequest: item.onRequest,
          })),
      );
    }
    if (method === 'GET' && path === '/admin/extras') {
      return json(route, 200, sorted().map(view));
    }
    if (method === 'POST' && path === '/admin/extras') {
      if (state.length >= 50) {
        return json(route, 409, error('TOO_MANY_EXTRAS', 409));
      }
      if (body['onRequest'] === true && body['price'] !== null && body['price'] !== undefined) {
        return json(route, 400, error('VALIDATION_FAILED', 400, { price: 'NOT_APPLICABLE' }));
      }
      const id = nextId++;
      const created: MockExtra = {
        id,
        code: `service-${id}`,
        displayOrder: Math.max(0, ...state.map(({ displayOrder }) => displayOrder)) + 1,
        isPublished: false,
        nameFr: String(body['nameFr']),
        nameEn: String(body['nameEn']),
        descriptionFr: String(body['descriptionFr']),
        descriptionEn: String(body['descriptionEn']),
        price: body['onRequest'] === true ? null : Number(body['price']),
        billing: body['billing'] as MockExtra['billing'],
        onRequest: body['onRequest'] === true,
        createdAt: DATE,
        updatedAt: DATE,
      };
      state.push(created);
      return json(route, 201, view(created));
    }
    if (method === 'PUT' && path === '/admin/extras/order') {
      (body['ids'] as number[]).forEach((id, index) => {
        const item = state.find((candidate) => candidate.id === id);
        if (item) {
          item.displayOrder = index + 1;
        }
      });
      return json(route, 200, sorted().map(view));
    }
    const match = /^\/admin\/extras\/(\d+)(\/visibility)?$/.exec(path);
    if (!match) {
      return route.fallback();
    }
    const index = state.findIndex(({ id }) => id === Number(match[1]));
    const item = state[index];
    if (!item) {
      return json(route, 404, error('EXTRA_NOT_FOUND', 404));
    }
    if (method === 'GET' && !match[2]) {
      return json(route, 200, view(item));
    }
    if (method === 'PATCH' && match[2]) {
      item.isPublished = body['isPublished'] === true;
      return json(route, 200, view(item));
    }
    if (method === 'PATCH') {
      const onRequest =
        body['onRequest'] === undefined ? item.onRequest : body['onRequest'] === true;
      if (onRequest && body['price'] !== undefined && body['price'] !== null) {
        return json(route, 400, error('VALIDATION_FAILED', 400, { price: 'NOT_APPLICABLE' }));
      }
      Object.assign(item, body, { onRequest });
      if (onRequest) {
        item.price = null;
      }
      return json(route, 200, view(item));
    }
    if (method === 'DELETE') {
      if (item.inUse) {
        return json(route, 409, error('EXTRA_IN_USE', 409));
      }
      state.splice(index, 1);
      return route.fulfill({ status: 204 });
    }
    return route.fallback();
  });
}
