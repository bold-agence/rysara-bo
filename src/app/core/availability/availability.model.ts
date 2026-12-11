import type { MaintenanceReason } from '../reservations/reservations.model';

export type { MaintenanceReason };

/**
 * Types des disponibilités, tels que les renvoie l'API (`/admin/availability`). Les dates sont des
 * chaînes AAAA-MM-JJ ; une période va de sa première nuit (incluse) à sa réouverture (exclue).
 */

export type BlockType = 'SOLD_ELSEWHERE' | 'MAINTENANCE' | 'CLOSED';
export type SaleChannel =
  'BOOKING' | 'AIRBNB' | 'WHATSAPP' | 'PHONE' | 'EMAIL' | 'WALK_IN' | 'AGENCY' | 'OTHER';
export type BatchStatus = 'UPCOMING' | 'IN_PROGRESS' | 'FINISHED';
export type AccommodationCategory = 'ROOM' | 'STUDIO';

/** Une indisponibilité dans le détail d'une nuit, avec la période de son lot. */
export interface BlockEntry {
  readonly kind: 'BLOCK';
  readonly type: BlockType;
  readonly quantity: number | null;
  readonly source: SaleChannel | null;
  readonly otherSource: string | null;
  readonly reason: MaintenanceReason | null;
  readonly note: string | null;
  readonly batchId: string;
  readonly from: string;
  readonly to: string;
}

/** Une réservation dans le détail d'une nuit (seulement avec une permission réservations). */
export interface ReservationEntry {
  readonly kind: 'RESERVATION';
  readonly status: 'CONFIRMED' | 'PENDING';
  readonly reference: string;
  readonly guestName: string;
  readonly rooms: number;
  readonly checkIn: string;
  readonly checkOut: string;
}

export type CellEntry = BlockEntry | ReservationEntry;

/** Une nuit d'un hébergement. */
export interface NightCell {
  readonly night: string;
  /** Chambres encore à vendre (0 si la nuit est fermée). */
  readonly freeRooms: number;
  /** Chambres des réservations confirmées. */
  readonly booked: number;
  /** Chambres des demandes en attente (affichées, non déduites). */
  readonly pending: number;
  readonly soldElsewhere: number;
  readonly maintenance: number;
  readonly closed: boolean;
  readonly overbooked: boolean;
  readonly entries: readonly CellEntry[];
}

/** Un hébergement en ligne et ses nuits. */
export interface GridAccommodation {
  readonly id: number;
  readonly slug: string;
  readonly nameFr: string;
  readonly category: AccommodationCategory;
  readonly stock: number;
  /** Prix d'une nuit (chambres) ; null pour un studio (forfaits non envoyés par la grille). */
  readonly nightlyRate: number | null;
  readonly isPublished: boolean;
  readonly nights: readonly NightCell[];
}

export interface Option<T extends string> {
  readonly code: T;
  readonly label: string;
}

/** GET /admin/availability?from&to (92 nuits au plus). */
export interface AvailabilityGrid {
  readonly from: string;
  readonly to: string;
  /** Aujourd'hui à Dakar : les nuits d'avant ne se modifient plus. */
  readonly today: string;
  readonly sources: readonly Option<SaleChannel>[];
  readonly reasons: readonly Option<MaintenanceReason>[];
  readonly accommodations: readonly GridAccommodation[];
}

/** POST /admin/availability/changes : actions de la grille et de « Chambres prises par type ». */
export type AvailabilityChange =
  | {
      readonly action: 'SELL_ELSEWHERE';
      readonly accommodationIds: readonly number[];
      readonly from: string;
      readonly to: string;
      readonly quantity?: number;
      readonly source?: SaleChannel;
    }
  | {
      readonly action: 'CANCEL_SALE' | 'CLOSE' | 'REOPEN';
      readonly accommodationIds: readonly number[];
      readonly from: string;
      readonly to: string;
      readonly quantity?: number;
    }
  | {
      readonly action: 'SET_SOLD_ELSEWHERE';
      readonly rows: readonly SoldElsewhereRow[];
      readonly source?: SaleChannel;
      readonly otherSource?: string | null;
    };

/** Une ligne de SET_SOLD_ELSEWHERE : chambres prises au total, réservations confirmées comprises. */
export interface SoldElsewhereRow {
  readonly accommodationId: number;
  readonly from: string;
  readonly to: string;
  readonly taken: number;
}

/** Réponse d'une modification : les lignes recalculées sur les nuits touchées. */
export interface ChangeResult {
  readonly batchIds: readonly (string | null)[];
  readonly accommodations: readonly GridAccommodation[];
}

export interface BatchDetail {
  readonly batchId: string;
  readonly type: BlockType;
  readonly status: BatchStatus;
  readonly from: string;
  readonly to: string;
  readonly nightCount: number;
  /** Plus grande quantité du lot ; null pour une fermeture. */
  readonly quantity: number | null;
  readonly source: SaleChannel | null;
  readonly otherSource: string | null;
  readonly reason: MaintenanceReason | null;
  readonly note: string | null;
  readonly accommodations: readonly { id: number; slug: string; nameFr: string }[];
  readonly createdAt: string;
  readonly createdBy: { id: number; firstName: string; lastName: string } | null;
  readonly nights: readonly { accommodationId: number; night: string; quantity: number | null }[];
}

/** PATCH /admin/availability/batches/:id : champs absents = inchangés. */
export interface UpdateBatchRequest {
  readonly accommodationIds?: readonly number[];
  readonly from?: string;
  readonly to?: string;
  readonly quantity?: number;
  readonly reason?: MaintenanceReason;
  readonly note?: string | null;
}
