import { GridAccommodation } from '../availability/availability.model';
import { MessageSubject } from '../messages/messages.model';
import { ReservationSource } from '../reservations/reservations.model';

/**
 * Tableau de bord tel que le renvoie rysara-api (`GET /admin/dashboard`, dashboard.view,
 * src/dashboard/dashboard-views.ts). Chaque bloc vaut null sans la permission de son module :
 * réservations (chiffres, « À traiter », arrivées), messages, disponibilités (grille).
 */
export interface Dashboard {
  /** Aujourd'hui à Dakar (AAAA-MM-JJ). */
  readonly today: string;
  /** Cette semaine : du lundi (inclus) au lundi suivant (exclu). */
  readonly week: { readonly from: string; readonly to: string };
  readonly counts: DashboardCounts;
  /** Les 5 demandes en attente les plus urgentes, et leur total. */
  readonly toProcess: { readonly total: number; readonly items: readonly ToProcessItem[] } | null;
  /** Réservations confirmées qui arrivent cette semaine (jours passés de la semaine compris). */
  readonly arrivals: readonly ArrivalItem[] | null;
  /** Les 5 messages non lus les plus récents, et leur total. */
  readonly unreadMessages: {
    readonly total: number;
    readonly items: readonly UnreadMessageItem[];
  } | null;
  /** Mêmes cases que la grille des disponibilités, du lundi au dimanche. */
  readonly weekGrid: {
    readonly from: string;
    readonly to: string;
    readonly today: string;
    readonly accommodations: readonly GridAccommodation[];
  } | null;
}

export interface DashboardCounts {
  readonly pendingReservations: number | null;
  readonly arrivals: number | null;
  readonly upcomingStays: number | null;
  readonly upcomingNights: number | null;
  readonly unreadMessages: number | null;
}

interface StaySummary {
  readonly id: number;
  readonly reference: string;
  readonly source: ReservationSource;
  readonly sourceLabel: string;
  readonly guest: { readonly firstName: string | null; readonly lastName: string };
  readonly checkIn: string;
  readonly checkOut: string;
  readonly nights: number;
  readonly roomCount: number;
  readonly adults: number;
  readonly children: number;
}

export interface ToProcessItem extends StaySummary {
  /** Saisie du back-office (sinon demande du site). */
  readonly isManual: boolean;
  readonly accommodation: {
    readonly id: number;
    readonly slug: string;
    readonly nameFr: string;
    /** Chemin `/assets/…` de la photo de couverture sur le site, ou null. */
    readonly coverPath: string | null;
  };
  /** Montant de l'API (FCFA), ou null s'il n'est pas encore fixé. */
  readonly amount: number | null;
  readonly createdAt: string;
  readonly availability: {
    readonly sufficient: boolean;
    readonly conflicts: readonly Readonly<Record<string, string | number>>[];
  };
}

export interface ArrivalItem extends StaySummary {
  readonly accommodation: { readonly id: number; readonly slug: string; readonly nameFr: string };
  /** « 14:30 », ou null si le client ne l'a pas indiquée. */
  readonly arrivalTime: string | null;
  /** Noms des services, dans l'ordre. */
  readonly extras: readonly string[];
  readonly airportTransfer: boolean;
}

export interface UnreadMessageItem {
  readonly id: number;
  readonly fullName: string;
  readonly subject: MessageSubject;
  readonly subjectLabel: string;
  readonly excerpt: string;
  readonly receivedAt: string;
}
