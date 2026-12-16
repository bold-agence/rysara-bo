import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { send } from '../http/send';
import {
  AccommodationOption,
  CreateReservationRequest,
  DeclineReason,
  EmailChoice,
  ExtraChoice,
  MailPreview,
  MaintenanceBlockRequest,
  PublicExtra,
  PublishedAccommodation,
  Quote,
  QuoteRequest,
  ReservationActionResult,
  ReservationDetail,
  ReservationList,
  ReservationQuery,
  UpdateReservationRequest,
} from './reservations.model';

/**
 * Appels de l'API pour les réservations (`/admin/reservations`). Lire demande reservations.view
 * ou reservations.manage ; modifier, reservations.manage. Le back-office ne calcule aucun prix :
 * montants, devis et lignes de services viennent de l'API.
 * Toutes les méthodes rejettent une ApiError.
 */
@Injectable({ providedIn: 'root' })
export class ReservationsApi {
  private readonly http = inject(HttpClient);

  /** Plus récentes d'abord, 10 par page (LIST_PAGE_SIZE). */
  list(query: ReservationQuery): Promise<ReservationList> {
    let params = new HttpParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== '') {
        params = params.set(key, String(value));
      }
    }
    return send(this.http.get<ReservationList>('/admin/reservations', { params }));
  }

  get(reference: string): Promise<ReservationDetail> {
    return send(this.http.get<ReservationDetail>(path(reference)));
  }

  /** Saisie manuelle → la fiche créée. */
  create(body: CreateReservationRequest): Promise<ReservationDetail> {
    return send(this.http.post<ReservationDetail>('/admin/reservations', body));
  }

  update(reference: string, body: UpdateReservationRequest): Promise<ReservationActionResult> {
    return send(this.http.patch<ReservationActionResult>(path(reference), body));
  }

  /** La liste COMPLÈTE des services (vide = aucun). */
  updateExtras(
    reference: string,
    extras: readonly ExtraChoice[],
    email: EmailChoice = {},
  ): Promise<ReservationActionResult> {
    return send(
      this.http.put<ReservationActionResult>(`${path(reference)}/extras`, { extras, ...email }),
    );
  }

  /** Texte, ou null pour effacer la note. */
  updateNote(reference: string, internalNote: string | null): Promise<ReservationDetail> {
    return send(this.http.patch<ReservationDetail>(`${path(reference)}/note`, { internalNote }));
  }

  confirmationPreview(reference: string): Promise<MailPreview> {
    return send(this.http.get<MailPreview>(`${path(reference)}/confirmation-preview`));
  }

  declinePreview(reference: string, reason: DeclineReason): Promise<MailPreview> {
    return send(
      this.http.get<MailPreview>(`${path(reference)}/decline-preview`, { params: { reason } }),
    );
  }

  confirm(reference: string, email: EmailChoice): Promise<ReservationActionResult> {
    return send(this.http.post<ReservationActionResult>(`${path(reference)}/confirm`, email));
  }

  decline(
    reference: string,
    reason: DeclineReason,
    email: EmailChoice,
  ): Promise<ReservationActionResult> {
    return send(
      this.http.post<ReservationActionResult>(`${path(reference)}/decline`, { reason, ...email }),
    );
  }

  /** Sans e-mail : l'API n'en a pas encore pour l'annulation. */
  cancel(reference: string): Promise<ReservationDetail> {
    return send(this.http.post<ReservationDetail>(`${path(reference)}/cancel`, {}));
  }

  resetToPending(reference: string): Promise<ReservationDetail> {
    return send(this.http.post<ReservationDetail>(`${path(reference)}/reset-to-pending`, {}));
  }

  /** Saisie manuelle seulement (une demande du site : 409 WEBSITE_RESERVATION). */
  remove(reference: string): Promise<void> {
    return send(this.http.delete<void>(path(reference)));
  }

  /** Tous les hébergements (en ligne ou non) : id, slug, nom. */
  accommodationOptions(): Promise<AccommodationOption[]> {
    return send(this.http.get<AccommodationOption[]>('/admin/accommodations/options'));
  }

  /** Hébergements en ligne (liste publique) : seulement leur slug et leur catégorie sont lus. */
  publishedAccommodations(): Promise<PublishedAccommodation[]> {
    return send(this.http.get<PublishedAccommodation[]>('/accommodations'));
  }

  /** Services en ligne (liste publique). */
  publicExtras(): Promise<PublicExtra[]> {
    return send(this.http.get<PublicExtra[]>('/extras'));
  }

  /** Devis public d'un séjour (hébergement en ligne seulement). */
  async quote(body: QuoteRequest): Promise<Quote> {
    const { amount, onQuote } = await send(this.http.post<Quote>('/reservations/quote', body));
    return { amount, onQuote };
  }

  /** Rend des chambres indisponibles (availability.edit). */
  blockMaintenance(block: MaintenanceBlockRequest): Promise<void> {
    const { accommodationId, ...rest } = block;
    return send(
      this.http.post<void>('/admin/availability/changes', {
        action: 'BLOCK_MAINTENANCE',
        accommodationIds: [accommodationId],
        ...rest,
      }),
    );
  }
}

function path(reference: string): string {
  return `/admin/reservations/${encodeURIComponent(reference)}`;
}
