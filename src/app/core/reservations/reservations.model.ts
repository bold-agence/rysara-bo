import { AccommodationCategory } from '../accommodations/accommodations.model';

/**
 * Réservations telles que les renvoie rysara-api (src/reservations/reservation-views.ts) : le
 * back-office les affiche sans rien recalculer. Les montants sont en FCFA, entiers ; null = non
 * renseigné ou sur devis.
 */

/**
 * EXPIRED : demande restée en attente après sa date d'arrivée, passée ainsi chaque nuit par l'API
 * (sans e-mail). Plus aucune action ensuite, sauf la note interne (et la suppression d'une saisie).
 */
export type ReservationStatus = 'PENDING' | 'CONFIRMED' | 'DECLINED' | 'CANCELLED' | 'EXPIRED';

export type ReservationSource =
  'WEBSITE' | 'BOOKING' | 'AIRBNB' | 'WHATSAPP' | 'PHONE' | 'EMAIL' | 'WALK_IN' | 'OTHER';

/** Sources d'une saisie manuelle (WEBSITE est réservée aux demandes du site). */
export type ManualSource = Exclude<ReservationSource, 'WEBSITE'>;

export type DeclineReason = 'FULLY_BOOKED' | 'DATES_UNAVAILABLE' | 'CAPACITY_EXCEEDED';

export type Language = 'fr' | 'en';

export type BillingMode = 'FLAT' | 'PER_NIGHT' | 'PER_DAY';

export type MaintenanceReason = 'WORKS' | 'UPKEEP' | 'CLOSURE' | 'OTHER';

export interface ReservationGuest {
  readonly id: number;
  readonly firstName: string | null;
  readonly lastName: string;
  readonly email: string | null;
  readonly phone: string | null;
}

/**
 * Photo principale de l'hébergement (couverture, sinon la première) : même chemin et mêmes textes
 * alternatifs que les photos de la fiche hébergement ; null s'il n'a pas de photo.
 */
export interface ReservationPhoto {
  /** Chemin `/assets/…` sur le site. */
  readonly path: string;
  readonly altFr: string | null;
  readonly altEn: string | null;
}

/** Une ligne de la liste. */
export interface ReservationListItem {
  readonly id: number;
  readonly reference: string;
  readonly status: ReservationStatus;
  readonly source: ReservationSource;
  /** « Booking.com », « Site »… ou le texte de la source « Autre ». */
  readonly sourceLabel: string;
  readonly guest: ReservationGuest;
  readonly accommodation: {
    readonly id: number;
    readonly slug: string;
    readonly nameFr: string;
    readonly photo: ReservationPhoto | null;
  };
  /** Première nuit (AAAA-MM-JJ). */
  readonly checkIn: string;
  /** Jour du départ (exclu). */
  readonly checkOut: string;
  readonly nights: number;
  readonly roomCount: number;
  readonly adults: number;
  readonly children: number;
  readonly amount: number | null;
  readonly createdAt: string;
}

/** Une ligne de service, au prix figé de la réservation. */
export interface ExtraLine {
  readonly code: string;
  readonly nameFr: string;
  readonly nameEn: string;
  readonly billing: BillingMode;
  /** null = sur demande. */
  readonly unitPrice: number | null;
  readonly quantity: number | null;
  readonly amount: number | null;
  readonly onRequest: boolean;
}

/** Une nuit sans assez de chambres (refus « tout ou rien » de l'API). */
export type ApiConflict = Readonly<Record<string, string | number>>;

interface Author {
  readonly id: number;
  readonly firstName: string;
  readonly lastName: string;
}

/** La fiche complète. */
export interface ReservationDetail extends ReservationListItem {
  readonly guest: ReservationGuest & { readonly country: string | null };
  readonly accommodation: ReservationListItem['accommodation'] & {
    readonly nameEn: string;
    readonly category: AccommodationCategory;
  };
  readonly otherSource: string | null;
  /** Saisie du back-office (toute source autre que WEBSITE). */
  readonly isManual: boolean;
  readonly language: Language;
  readonly arrivalTime: string | null;
  /** Montant saisi à la main (gardé quand le séjour change). */
  readonly amountIsManual: boolean;
  /** Montant d'après les tarifs du jour (« D'après les tarifs : … »). */
  readonly calculatedAmount: number | null;
  readonly extras: readonly ExtraLine[];
  readonly message: string | null;
  readonly internalNote: string | null;
  readonly declineReason: DeclineReason | null;
  readonly confirmedAt: string | null;
  readonly handledBy: Author | null;
  readonly createdBy: Author | null;
  readonly updatedAt: string;
  /** Demande en attente : assez de chambres libres pour la confirmer ? (sinon null) */
  readonly availability: {
    readonly sufficient: boolean;
    readonly conflicts: readonly ApiConflict[];
  } | null;
}

/** Réponse d'une action qui peut envoyer un e-mail au client. */
export interface ReservationActionResult extends ReservationDetail {
  /** false aussi quand l'envoi a échoué : prévenir le client autrement. */
  readonly emailSent: boolean;
}

export type StatusCounts = Readonly<Record<'ALL' | ReservationStatus, number>>;

export interface ReservationList {
  readonly page: number;
  readonly perPage: number;
  /** Réservations qui passent les filtres (statut compris). */
  readonly total: number;
  /** Par statut, avec tous les filtres sauf le statut (onglets). */
  readonly counts: StatusCounts;
  readonly items: readonly ReservationListItem[];
}

/** Filtres de GET /admin/reservations (tous facultatifs). */
export interface ReservationQuery {
  readonly status?: ReservationStatus;
  readonly source?: ReservationSource;
  readonly accommodationId?: number;
  readonly from?: string;
  readonly to?: string;
  readonly q?: string;
  readonly page?: number;
  readonly perPage?: number;
}

/** Aperçu d'un e-mail au client, à relire et modifier avant l'envoi. */
export interface MailPreview {
  readonly to: string | null;
  /** Le client a une adresse e-mail. */
  readonly canSend: boolean;
  readonly language: Language;
  readonly subject: string;
  readonly body: string;
}

/** E-mail d'une action : envoi ou non, texte relu (sinon le texte prérempli). */
export interface EmailChoice {
  readonly sendEmail?: boolean;
  readonly subject?: string;
  readonly body?: string;
}

/**
 * Hébergement proposé dans les filtres et la saisie (`GET /admin/accommodations/options`) :
 * tous, en ligne ou non, dans l'ordre d'affichage.
 */
export interface AccommodationOption {
  readonly id: number;
  readonly slug: string;
  readonly nameFr: string;
  readonly isPublished: boolean;
  /** Chambres en stock : une réservation en prend au plus autant (1 pour un studio). */
  readonly stock: number;
  /** Capacités PAR chambre (n chambres acceptent n × ces nombres). */
  readonly maxAdults: number;
  readonly maxChildren: number;
  /** Chambre ou studio : accord des libellés du nombre (« Chambres », « Studios »). */
  readonly category: AccommodationCategory;
}

/** Service en ligne (`GET /extras`, liste publique). */
export interface PublicExtra {
  readonly code: string;
  readonly name: { readonly fr: string; readonly en: string };
  readonly price: number | null;
  readonly billing: BillingMode;
  readonly onRequest: boolean;
}

/** Un service choisi ; `days` seulement pour un service facturé par jour. */
export interface ExtraChoice {
  readonly code: string;
  readonly days?: number | null;
}

export interface GuestInput {
  readonly lastName: string;
  readonly firstName?: string | null;
  readonly email?: string | null;
  readonly phone?: string | null;
  readonly country?: string | null;
}

/** POST /admin/reservations : `amount` absent = calculé par l'API. */
export interface CreateReservationRequest {
  readonly accommodationId: number;
  readonly checkIn: string;
  readonly checkOut: string;
  readonly roomCount: number;
  readonly adults: number;
  readonly children: number;
  readonly guest: GuestInput;
  readonly source: ManualSource;
  readonly otherSource?: string | null;
  readonly status: 'CONFIRMED' | 'PENDING';
  readonly amount?: number | null;
  readonly language: Language;
  readonly arrivalTime?: string | null;
  readonly internalNote?: string | null;
  readonly extras?: readonly ExtraChoice[];
}

/**
 * PATCH /admin/reservations/:reference : champ absent = inchangé. `amountMode: 'CALCULATED'`
 * (sans `amount`) rend le montant au calcul de l'API.
 */
export interface UpdateReservationRequest extends EmailChoice {
  readonly accommodationId?: number;
  readonly checkIn?: string;
  readonly checkOut?: string;
  readonly roomCount?: number;
  readonly adults?: number;
  readonly children?: number;
  readonly guest?: GuestInput;
  readonly amount?: number | null;
  readonly amountMode?: 'CALCULATED';
  readonly source?: ManualSource;
  readonly otherSource?: string | null;
  readonly language?: Language;
  readonly arrivalTime?: string | null;
}

/** Corps du devis public (POST /reservations/quote). */
export interface QuoteRequest {
  readonly accommodation: string;
  readonly checkIn: string;
  readonly checkOut: string;
  readonly roomCount: number;
  readonly adults: number;
  readonly children: number;
  readonly extras: readonly string[];
}

/** Ce qui sert du devis : le montant (null = sur devis). */
export interface Quote {
  readonly amount: number | null;
  readonly onQuote: boolean;
}

/** Indisponibilité (POST /admin/availability/changes, action BLOCK_MAINTENANCE). */
export interface MaintenanceBlockRequest {
  readonly accommodationId: number;
  /** Première nuit (incluse). */
  readonly from: string;
  /** Réouverture (exclue). */
  readonly to: string;
  readonly quantity: number;
  readonly reason: MaintenanceReason;
  readonly note?: string | null;
}
