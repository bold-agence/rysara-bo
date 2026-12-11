import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { send } from '../http/send';
import { AdminExtra, CreateExtraRequest, UpdateExtraRequest } from './extras.model';

/**
 * Appels de l'API pour les services de l'hôtel (`/admin/extras`, extras.manage). Toutes les
 * méthodes rejettent une ApiError.
 */
@Injectable({ providedIn: 'root' })
export class ExtrasApi {
  private readonly http = inject(HttpClient);

  /** Tous les services, en ligne ou non, dans l'ordre d'affichage. */
  list(): Promise<AdminExtra[]> {
    return send(this.http.get<AdminExtra[]>('/admin/extras'));
  }

  create(request: CreateExtraRequest): Promise<AdminExtra> {
    return send(this.http.post<AdminExtra>('/admin/extras', request));
  }

  update(id: number, request: UpdateExtraRequest): Promise<AdminExtra> {
    return send(this.http.patch<AdminExtra>(path(id), request));
  }

  setVisibility(id: number, isPublished: boolean): Promise<AdminExtra> {
    return send(this.http.patch<AdminExtra>(`${path(id)}/visibility`, { isPublished }));
  }

  /** Nouvel ordre, avec les id de TOUS les services. */
  reorder(ids: readonly number[]): Promise<AdminExtra[]> {
    return send(this.http.put<AdminExtra[]>('/admin/extras/order', { ids }));
  }

  /** Refusé (EXTRA_IN_USE) si le service figure dans une réservation, même annulée. */
  remove(id: number): Promise<void> {
    return send(this.http.delete<void>(path(id)));
  }
}

function path(id: number): string {
  return `/admin/extras/${encodeURIComponent(String(id))}`;
}
