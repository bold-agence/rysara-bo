/**
 * Hébergements vus par le back-office, tels que les renvoie rysara-api
 * (`/admin/accommodations`, src/accommodations/accommodation-views.ts).
 * Les 8 hébergements sont fixes : l'API ne permet ni d'en créer ni d'en supprimer.
 */

/** Chambre (prix par nuit) ou studio (forfaits à la semaine, 7 nuits au minimum). */
export type AccommodationCategory = 'ROOM' | 'STUDIO';

export interface AdminPhoto {
  readonly id: number;
  /** Chemin d'une image du site public : `/assets/…`. */
  readonly path: string;
  readonly altFr: string | null;
  readonly altEn: string | null;
  readonly displayOrder: number;
  readonly isCover: boolean;
}

export interface AdminAmenity {
  readonly id: number;
  readonly labelFr: string;
  readonly labelEn: string;
  /** Code d'une icône de `GET /icons` ; null : icône générique sur le site. */
  readonly icon: string | null;
  readonly displayOrder: number;
}

export interface AdminAccommodation {
  readonly id: number;
  readonly slug: string;
  readonly category: AccommodationCategory;
  readonly displayOrder: number;
  readonly isPublished: boolean;
  readonly nameFr: string;
  readonly nameEn: string;
  readonly introFr: string;
  readonly introEn: string;
  readonly descriptionFr: string;
  readonly descriptionEn: string;
  readonly viewFr: string;
  readonly viewEn: string;
  readonly bedFr: string;
  readonly bedEn: string;
  /** En m². */
  readonly surfaceArea: number;
  readonly maxAdults: number;
  readonly maxChildren: number;
  /** Nombre de chambres identiques (toujours 1 pour un studio). */
  readonly stock: number;
  /** Fixé par la catégorie : 1 pour une chambre, 7 pour un studio. */
  readonly minimumNights: number;
  /** Chambre seulement (FCFA). */
  readonly nightlyRate: number | null;
  /** Studio seulement : les 4 forfaits (FCFA), strictement croissants. */
  readonly oneWeekRate: number | null;
  readonly twoWeeksRate: number | null;
  readonly threeWeeksRate: number | null;
  readonly oneMonthRate: number | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  /** Dans l'ordre d'affichage. */
  readonly photos: readonly AdminPhoto[];
  /** Dans l'ordre d'affichage. */
  readonly amenities: readonly AdminAmenity[];
}

/** Icône du catalogue (`GET /icons`) : `svg` ne contient que des `<path>` et des `<circle>`. */
export interface IconDefinition {
  readonly code: string;
  readonly label: string;
  readonly svg: string;
}

/** Textes de la fiche : champ absent = inchangé ; un texte envoyé ne peut pas être vide. */
export interface UpdateContentRequest {
  nameFr?: string;
  nameEn?: string;
  introFr?: string;
  introEn?: string;
  descriptionFr?: string;
  descriptionEn?: string;
  viewFr?: string;
  viewEn?: string;
  bedFr?: string;
  bedEn?: string;
  surfaceArea?: number;
}

/** Prix, stock et capacités : champ absent = inchangé. */
export interface UpdatePricingRequest {
  nightlyRate?: number;
  oneWeekRate?: number;
  twoWeeksRate?: number;
  threeWeeksRate?: number;
  oneMonthRate?: number;
  stock?: number;
  maxAdults?: number;
  maxChildren?: number;
}

/** Liste complète des équipements, dans l'ordre (elle remplace l'ancienne). */
export interface AmenityRequest {
  labelFr: string;
  labelEn: string;
  icon: string | null;
}

/** Modification d'une photo existante : champ absent = inchangé. */
export interface UpdatePhotoRequest {
  altFr?: string | null;
  altEn?: string | null;
  isCover?: boolean;
}
