import { coverOf } from './accommodation-labels';
import {
  AccommodationCategory,
  AdminAccommodation,
  AmenityRequest,
  UpdateContentRequest,
  UpdatePhotoRequest,
  UpdatePricingRequest,
} from './accommodations.model';

/**
 * Brouillon de la fiche d'un hébergement : ce que l'on modifie avant « Enregistrer ». Fonctions
 * pures : comparer au dernier état enregistré, vérifier avant l'envoi, préparer les requêtes.
 *
 * La fiche se découpe en quatre parties, chacune envoyée par sa route de l'API :
 * - `content` : textes FR/EN et surface (accommodations.content) ;
 * - `amenities` : équipements, liste complète (accommodations.content) ;
 * - `pricing` : prix, stock et capacités (accommodations.pricing) ;
 * - `photos` : photo principale, ordre, retrait, textes alternatifs (accommodations.content).
 */

/** Limites de l'API (rysara-api, accommodation-rules.ts et DTO). */
export const LIMITS = {
  maxRate: 100_000_000,
  maxGuests: 20,
  roomStockMax: 20,
  maxSurface: 1000,
  maxAmenities: 40,
  amenityLabel: 150,
  alt: 255,
} as const;

/** Longueur maximale de chaque texte de la fiche. */
export const TEXT_LIMITS = {
  name: 100,
  intro: 2000,
  description: 5000,
  view: 100,
  bed: 100,
} as const;

export type TextKey = keyof typeof TEXT_LIMITS;
export type Lang = 'Fr' | 'En';
export type TextField = `${TextKey}${Lang}`;
export type ContentField = TextField | 'surfaceArea';

const TEXT_KEYS = Object.keys(TEXT_LIMITS) as TextKey[];
export const TEXT_FIELDS: readonly TextField[] = TEXT_KEYS.flatMap((key) => [
  `${key}Fr` as const,
  `${key}En` as const,
]);

/** Les 4 forfaits d'un studio, du plus court au plus long. */
export const PACKAGE_FIELDS = [
  'oneWeekRate',
  'twoWeeksRate',
  'threeWeeksRate',
  'oneMonthRate',
] as const;
export type PackageField = (typeof PACKAGE_FIELDS)[number];

export const PACKAGE_LABELS: Readonly<Record<PackageField, string>> = {
  oneWeekRate: '1 semaine',
  twoWeeksRate: '2 semaines',
  threeWeeksRate: '3 semaines',
  oneMonthRate: '1 mois',
};

export const PRICING_FIELDS = [
  'nightlyRate',
  ...PACKAGE_FIELDS,
  'stock',
  'maxAdults',
  'maxChildren',
] as const;
export type PricingField = (typeof PRICING_FIELDS)[number];

/** Champs de prix et de capacités que l'API accepte pour cette catégorie. */
export function pricingFieldsOf(category: AccommodationCategory): readonly PricingField[] {
  return category === 'STUDIO'
    ? [...PACKAGE_FIELDS, 'maxAdults', 'maxChildren']
    : ['nightlyRate', 'stock', 'maxAdults', 'maxChildren'];
}

/** Bornes de chaque nombre (incluses). */
const RANGES: Readonly<Record<PricingField | 'surfaceArea', readonly [number, number]>> = {
  nightlyRate: [1, LIMITS.maxRate],
  oneWeekRate: [1, LIMITS.maxRate],
  twoWeeksRate: [1, LIMITS.maxRate],
  threeWeeksRate: [1, LIMITS.maxRate],
  oneMonthRate: [1, LIMITS.maxRate],
  stock: [1, LIMITS.roomStockMax],
  maxAdults: [1, LIMITS.maxGuests],
  maxChildren: [0, LIMITS.maxGuests],
  surfaceArea: [1, LIMITS.maxSurface],
};

export interface AmenityDraft {
  /** Clé stable de la ligne (`a12` : équipement enregistré ; `n3` : ajouté, pas encore envoyé). */
  readonly key: string;
  readonly labelFr: string;
  readonly labelEn: string;
  readonly icon: string | null;
}

export interface PhotoDraft {
  readonly id: number;
  readonly path: string;
  readonly altFr: string;
  readonly altEn: string;
}

export interface AccommodationDraft {
  /** Textes et surface, tels que saisis. */
  readonly content: Readonly<Record<ContentField, string>>;
  /** Nombres tels que saisis (chiffres seulement) ; vide si l'API n'a pas de valeur. */
  readonly pricing: Readonly<Record<PricingField, string>>;
  readonly amenities: readonly AmenityDraft[];
  /** La première est la photo principale ; les suivantes, la galerie dans l'ordre. */
  readonly photos: readonly PhotoDraft[];
}

export type DraftPart = keyof AccommodationDraft;

/** Ordre d'envoi des parties. */
export const DRAFT_PARTS: readonly DraftPart[] = ['content', 'amenities', 'pricing', 'photos'];

/** Erreurs à afficher sous les champs : code d'erreur de champ (FIELD_ERROR_MESSAGES) par clé. */
export type DraftErrors = Readonly<Record<string, string>>;

/** Brouillon d'un hébergement enregistré : la photo principale passe en tête. */
export function toDraft(accommodation: AdminAccommodation): AccommodationDraft {
  const content = {} as Record<ContentField, string>;
  for (const field of TEXT_FIELDS) {
    content[field] = accommodation[field];
  }
  content.surfaceArea = String(accommodation.surfaceArea);

  const pricing = {} as Record<PricingField, string>;
  for (const field of PRICING_FIELDS) {
    const value = accommodation[field];
    pricing[field] = value === null ? '' : String(value);
  }

  const cover = coverOf(accommodation.photos);
  const photos = cover ? [cover, ...accommodation.photos.filter((photo) => photo !== cover)] : [];
  return {
    content,
    pricing,
    amenities: accommodation.amenities.map((amenity) => ({
      key: `a${amenity.id}`,
      labelFr: amenity.labelFr,
      labelEn: amenity.labelEn,
      icon: amenity.icon,
    })),
    photos: photos.map((photo) => ({
      id: photo.id,
      path: photo.path,
      altFr: photo.altFr ?? '',
      altEn: photo.altEn ?? '',
    })),
  };
}

/** Parties du brouillon qui diffèrent de l'état enregistré. */
export function changedParts(saved: AccommodationDraft, draft: AccommodationDraft): DraftPart[] {
  return DRAFT_PARTS.filter((part) => !samePart(part, saved, draft));
}

function samePart(part: DraftPart, a: AccommodationDraft, b: AccommodationDraft): boolean {
  switch (part) {
    case 'content':
      return sameRecord(a.content, b.content);
    case 'pricing':
      return sameRecord(a.pricing, b.pricing);
    case 'amenities':
      return sameList(
        a.amenities,
        b.amenities,
        (x, y) => x.labelFr === y.labelFr && x.labelEn === y.labelEn && x.icon === y.icon,
      );
    case 'photos':
      return sameList(
        a.photos,
        b.photos,
        (x, y) => x.id === y.id && x.altFr === y.altFr && x.altEn === y.altEn,
      );
  }
}

function sameRecord(
  a: Readonly<Record<string, string>>,
  b: Readonly<Record<string, string>>,
): boolean {
  return Object.keys(a).every((key) => a[key] === b[key]);
}

function sameList<T>(a: readonly T[], b: readonly T[], same: (x: T, y: T) => boolean): boolean {
  return a.length === b.length && a.every((item, index) => same(item, b[index] as T));
}

/** Garde les chiffres d'une saisie (« 132 500 » collé donne « 132500 »). */
export function digitsOnly(value: string): string {
  return value.replace(/\D/g, '');
}

/** Code d'erreur d'un nombre saisi, ou null s'il est correct. */
function numberError(value: string, [min, max]: readonly [number, number]): string | null {
  if (!value.trim()) {
    return 'REQUIRED';
  }
  if (!/^\d+$/.test(value)) {
    return 'MUST_BE_INTEGER';
  }
  const number = Number(value);
  return number < min ? 'TOO_SMALL' : number > max ? 'TOO_LARGE' : null;
}

/** Code d'erreur d'un texte obligatoire, ou null. */
function textError(value: string, max: number): string | null {
  const text = value.trim();
  return !text ? 'REQUIRED' : text.length > max ? 'TOO_LONG' : null;
}

/**
 * Vérifie les parties à envoyer, avec les mêmes règles que l'API. Clés des erreurs : nom du
 * champ (`nameEn`, `stock`), `amenities` (liste), `amenities.2.labelFr`, `photos.15.altFr`.
 */
export function validateDraft(
  draft: AccommodationDraft,
  category: AccommodationCategory,
  parts: readonly DraftPart[],
): DraftErrors {
  const errors: Record<string, string> = {};
  const add = (key: string, code: string | null) => {
    if (code) {
      errors[key] = code;
    }
  };

  if (parts.includes('content')) {
    for (const key of TEXT_KEYS) {
      add(`${key}Fr`, textError(draft.content[`${key}Fr`], TEXT_LIMITS[key]));
      add(`${key}En`, textError(draft.content[`${key}En`], TEXT_LIMITS[key]));
    }
    add('surfaceArea', numberError(draft.content.surfaceArea, RANGES.surfaceArea));
  }

  if (parts.includes('pricing')) {
    for (const field of pricingFieldsOf(category)) {
      add(field, numberError(draft.pricing[field], RANGES[field]));
    }
    if (category === 'STUDIO' && PACKAGE_FIELDS.every((field) => !errors[field])) {
      const field = firstNonIncreasing(draft.pricing);
      if (field) {
        errors[field] = 'RATES_NOT_INCREASING';
      }
    }
  }

  if (parts.includes('amenities')) {
    if (draft.amenities.length > LIMITS.maxAmenities) {
      errors['amenities'] = 'TOO_MANY_ITEMS';
    }
    draft.amenities.forEach((amenity, index) => {
      add(`amenities.${index}.labelFr`, textError(amenity.labelFr, LIMITS.amenityLabel));
      add(`amenities.${index}.labelEn`, textError(amenity.labelEn, LIMITS.amenityLabel));
    });
  }

  if (parts.includes('photos')) {
    for (const photo of draft.photos) {
      for (const lang of ['Fr', 'En'] as const) {
        if (photo[`alt${lang}`].trim().length > LIMITS.alt) {
          errors[`photos.${photo.id}.alt${lang}`] = 'TOO_LONG';
        }
      }
    }
  }
  return errors;
}

/** Premier forfait qui n'est pas strictement plus cher que le précédent (règle de l'API). */
export function firstNonIncreasing(
  pricing: Readonly<Record<PackageField, string>>,
): PackageField | null {
  for (let index = 1; index < PACKAGE_FIELDS.length; index++) {
    const previous = PACKAGE_FIELDS[index - 1] as PackageField;
    const field = PACKAGE_FIELDS[index] as PackageField;
    if (Number(pricing[field]) <= Number(pricing[previous])) {
      return field;
    }
  }
  return null;
}

/** Textes et surface qui changent (textes sans espaces autour) ; null : rien à envoyer. */
export function contentRequest(
  source: AdminAccommodation,
  draft: AccommodationDraft,
): UpdateContentRequest | null {
  const request: UpdateContentRequest = {};
  for (const field of TEXT_FIELDS) {
    const value = draft.content[field].trim();
    if (value !== source[field]) {
      request[field] = value;
    }
  }
  const surfaceArea = Number(draft.content.surfaceArea);
  if (surfaceArea !== source.surfaceArea) {
    request.surfaceArea = surfaceArea;
  }
  return Object.keys(request).length ? request : null;
}

/** Prix, stock et capacités qui changent (champs de la catégorie seulement) ; null : rien. */
export function pricingRequest(
  source: AdminAccommodation,
  draft: AccommodationDraft,
): UpdatePricingRequest | null {
  const request: UpdatePricingRequest = {};
  for (const field of pricingFieldsOf(source.category)) {
    const value = Number(draft.pricing[field]);
    if (value !== source[field]) {
      request[field] = value;
    }
  }
  return Object.keys(request).length ? request : null;
}

/** Liste complète des équipements à envoyer (libellés sans espaces autour). */
export function amenitiesRequest(draft: AccommodationDraft): AmenityRequest[] {
  return draft.amenities.map((amenity) => ({
    labelFr: amenity.labelFr.trim(),
    labelEn: amenity.labelEn.trim(),
    icon: amenity.icon,
  }));
}

/** Une requête de la partie photos. */
export type PhotoStep =
  | { readonly kind: 'remove'; readonly photoId: number }
  | { readonly kind: 'update'; readonly photoId: number; readonly request: UpdatePhotoRequest }
  | { readonly kind: 'order'; readonly ids: readonly number[] };

/**
 * Requêtes de la partie photos, dans l'ordre où les envoyer :
 * 1. retraits (l'ordre envoyé ensuite doit contenir toutes les photos restantes) ;
 * 2. textes alternatifs et nouvelle photo principale (marquée : le site ne dépend plus de l'ordre) ;
 * 3. nouvel ordre, s'il a changé.
 */
export function photoSteps(source: AdminAccommodation, draft: AccommodationDraft): PhotoStep[] {
  const kept = new Set(draft.photos.map((photo) => photo.id));
  const steps: PhotoStep[] = source.photos
    .filter((photo) => !kept.has(photo.id))
    .map((photo) => ({ kind: 'remove', photoId: photo.id }));

  const cover = coverOf(source.photos);
  draft.photos.forEach((photo, index) => {
    const current = source.photos.find((candidate) => candidate.id === photo.id);
    if (!current) {
      return;
    }
    const request: UpdatePhotoRequest = {};
    const altFr = photo.altFr.trim() || null;
    const altEn = photo.altEn.trim() || null;
    if (altFr !== current.altFr) {
      request.altFr = altFr;
    }
    if (altEn !== current.altEn) {
      request.altEn = altEn;
    }
    if (index === 0 && cover?.id !== photo.id) {
      request.isCover = true;
    }
    if (Object.keys(request).length) {
      steps.push({ kind: 'update', photoId: photo.id, request });
    }
  });

  const savedOrder = toDraft(source)
    .photos.map((photo) => photo.id)
    .filter((id) => kept.has(id));
  const order = draft.photos.map((photo) => photo.id).filter((id) => savedOrder.includes(id));
  if (order.some((id, index) => id !== savedOrder[index])) {
    steps.push({ kind: 'order', ids: order });
  }
  return steps;
}

/**
 * Brouillon après un enregistrement : les parties enregistrées reprennent l'état de l'API, les
 * parties en échec gardent la saisie (sans les photos que l'API n'a plus).
 */
export function rebaseDraft(
  saved: AccommodationDraft,
  draft: AccommodationDraft,
  failed: ReadonlySet<DraftPart>,
): AccommodationDraft {
  const ids = new Set(saved.photos.map((photo) => photo.id));
  return {
    content: failed.has('content') ? draft.content : saved.content,
    pricing: failed.has('pricing') ? draft.pricing : saved.pricing,
    amenities: failed.has('amenities') ? draft.amenities : saved.amenities,
    photos: failed.has('photos') ? draft.photos.filter((photo) => ids.has(photo.id)) : saved.photos,
  };
}
