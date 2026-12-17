import { amountLabel } from '../reservations/reservation-labels';
import { AccommodationCategory, AdminAccommodation, AdminPhoto } from './accommodations.model';

/** Surtitre d'une carte et de la fiche, comme le template. */
export const CATEGORY_LABELS: Readonly<Record<AccommodationCategory, string>> = {
  ROOM: 'Chambres & Suites',
  STUDIO: 'Appartements',
};

/** Location affichée dans la carte « Tarifs » (fixée par la catégorie, non modifiable). */
export const RENTAL_LABELS: Readonly<Record<AccommodationCategory, string>> = {
  ROOM: 'À la nuit',
  STUDIO: 'À la semaine',
};

/** Photo principale, comme le site : la photo marquée, sinon la première. */
export function coverOf(photos: readonly AdminPhoto[]): AdminPhoto | null {
  return photos.find((photo) => photo.isCover) ?? photos[0] ?? null;
}

/** Adresse d'une image du site public (`siteUrl` + `/assets/…`). */
export function photoUrl(siteUrl: string, path: string): string {
  return `${siteUrl}${path}`;
}

/** Image prête à afficher : adresse sur le site et texte alternatif en français. */
export interface PhotoView {
  readonly src: string;
  readonly alt: string;
}

/**
 * Photo principale d'un hébergement (réservations) : adresse construite comme dans Hébergements,
 * texte alternatif français, sinon « Nom, photo principale » (comme la fiche hébergement) ; null
 * sans photo (rien n'est affiché, pas de cadre vide).
 */
export function mainPhotoView(
  siteUrl: string,
  photo: { readonly path: string; readonly altFr: string | null } | null,
  name: string,
): PhotoView | null {
  if (!photo) {
    return null;
  }
  return {
    src: photoUrl(siteUrl, photo.path),
    alt: photo.altFr?.trim() || `${name}, photo principale`,
  };
}

/** Fiche de l'hébergement sur le site public (en ligne seulement : masquée, elle renvoie 404). */
export function publicPageUrl(siteUrl: string, slug: string): string {
  return `${siteUrl}/accommodation/${encodeURIComponent(slug)}`;
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count > 1 ? many : one}`;
}

/** « 20 m² · 2 adultes, 1 enfant · 4 chambres » ; studio : « 58 m² · 2 chambres » (lit). */
export function summaryLabel(accommodation: AdminAccommodation): string {
  const surface = `${accommodation.surfaceArea} m²`;
  if (accommodation.category === 'STUDIO') {
    return `${surface} · ${accommodation.bedFr}`;
  }
  const guests =
    plural(accommodation.maxAdults, 'adulte', 'adultes') +
    (accommodation.maxChildren
      ? `, ${plural(accommodation.maxChildren, 'enfant', 'enfants')}`
      : '');
  return `${surface} · ${guests} · ${plural(accommodation.stock, 'chambre', 'chambres')}`;
}

/** « dès 132 500 FCFA / nuit » ou « dès 540 000 FCFA / sem. » ; vide si l'API n'a pas de prix. */
export function priceLabel(accommodation: AdminAccommodation): string {
  const isStudio = accommodation.category === 'STUDIO';
  const rate = isStudio ? accommodation.oneWeekRate : accommodation.nightlyRate;
  return rate === null ? '' : `dès ${amountLabel(rate)} ${isStudio ? '/ sem.' : '/ nuit'}`;
}

/** Ordre après avoir déplacé l'élément `index` de `delta` cases (ordre inchangé hors limites). */
export function moveInOrder<T>(items: readonly T[], index: number, delta: number): T[] {
  const target = index + delta;
  const next = [...items];
  if (index < 0 || index >= next.length || target < 0 || target >= next.length) {
    return next;
  }
  const [item] = next.splice(index, 1) as [T];
  next.splice(target, 0, item);
  return next;
}

/** Icône d'un équipement sans icône choisie : la même que sur le site (rysara-front). */
export const FALLBACK_ICON = 'star';
