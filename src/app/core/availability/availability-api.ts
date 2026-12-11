import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { send } from '../http/send';
import {
  AvailabilityChange,
  AvailabilityGrid,
  BatchDetail,
  ChangeResult,
  UpdateBatchRequest,
} from './availability.model';

/**
 * Appels de l'API pour les disponibilités (`/admin/availability`). Lire demande availability.view
 * ou availability.edit ; modifier, availability.edit. Toutes les méthodes rejettent une ApiError.
 */
@Injectable({ providedIn: 'root' })
export class AvailabilityApi {
  private readonly http = inject(HttpClient);

  /** Grille des hébergements en ligne, de `from` (incluse) à `to` (exclue) : 92 nuits au plus. */
  grid(from: string, to: string): Promise<AvailabilityGrid> {
    const params = new HttpParams().set('from', from).set('to', to);
    return send(this.http.get<AvailabilityGrid>('/admin/availability', { params }));
  }

  change(change: AvailabilityChange): Promise<ChangeResult> {
    return send(this.http.post<ChangeResult>('/admin/availability/changes', change));
  }

  batch(batchId: string): Promise<BatchDetail> {
    return send(this.http.get<BatchDetail>(path(batchId)));
  }

  updateBatch(batchId: string, request: UpdateBatchRequest): Promise<BatchDetail> {
    return send(this.http.patch<BatchDetail>(path(batchId), request));
  }

  /** Lot à venir : supprimé ; lot en cours : levé dès aujourd'hui (les nuits passées restent). */
  removeBatch(batchId: string): Promise<void> {
    return send(this.http.delete<void>(path(batchId)));
  }
}

function path(batchId: string): string {
  return `/admin/availability/batches/${encodeURIComponent(batchId)}`;
}
