import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { send } from '../http/send';
import {
  AdminAccommodation,
  AmenityRequest,
  IconDefinition,
  UpdateContentRequest,
  UpdatePhotoRequest,
  UpdatePricingRequest,
} from './accommodations.model';

/**
 * Appels de l'API pour les hébergements (`/admin/accommodations`). Lire demande l'une des
 * permissions accommodations.content, accommodations.pricing ou accommodations.visibility ;
 * chaque modification demande la sienne (indiquée sur la méthode). Toutes les méthodes rejettent
 * une ApiError ; chaque modification renvoie l'hébergement à jour.
 *
 * L'envoi de nouvelles photos (`POST …/photos`) n'est pas utilisé : il attend une décision sur
 * le stockage des fichiers.
 */
@Injectable({ providedIn: 'root' })
export class AccommodationsApi {
  private readonly http = inject(HttpClient);

  /** Tous les hébergements, en ligne ou non, dans l'ordre d'affichage. */
  list(): Promise<AdminAccommodation[]> {
    return send(this.http.get<AdminAccommodation[]>('/admin/accommodations'));
  }

  get(id: number): Promise<AdminAccommodation> {
    return send(this.http.get<AdminAccommodation>(path(id)));
  }

  /** content : nouvel ordre, avec les id de TOUS les hébergements. */
  reorder(ids: readonly number[]): Promise<AdminAccommodation[]> {
    return send(this.http.put<AdminAccommodation[]>('/admin/accommodations/order', { ids }));
  }

  /** content : textes et surface. */
  updateContent(id: number, request: UpdateContentRequest): Promise<AdminAccommodation> {
    return send(this.http.patch<AdminAccommodation>(`${path(id)}/content`, request));
  }

  /** content : remplace la liste des équipements. */
  updateAmenities(id: number, amenities: readonly AmenityRequest[]): Promise<AdminAccommodation> {
    return send(this.http.put<AdminAccommodation>(`${path(id)}/amenities`, { amenities }));
  }

  /** pricing : prix, stock et capacités. */
  updatePricing(id: number, request: UpdatePricingRequest): Promise<AdminAccommodation> {
    return send(this.http.patch<AdminAccommodation>(`${path(id)}/pricing`, request));
  }

  /** visibility : en ligne (au moins une photo) ou masqué partout sur le site. */
  setVisibility(id: number, isPublished: boolean): Promise<AdminAccommodation> {
    return send(this.http.patch<AdminAccommodation>(`${path(id)}/visibility`, { isPublished }));
  }

  /** content : texte alternatif ou photo principale. */
  updatePhoto(
    id: number,
    photoId: number,
    request: UpdatePhotoRequest,
  ): Promise<AdminAccommodation> {
    return send(this.http.patch<AdminAccommodation>(photoPath(id, photoId), request));
  }

  /** content : la dernière photo d'un hébergement en ligne ne peut pas être retirée. */
  removePhoto(id: number, photoId: number): Promise<AdminAccommodation> {
    return send(this.http.delete<AdminAccommodation>(photoPath(id, photoId)));
  }

  /** content : nouvel ordre de la galerie, avec les id de TOUTES les photos. */
  reorderPhotos(id: number, ids: readonly number[]): Promise<AdminAccommodation> {
    return send(this.http.put<AdminAccommodation>(`${path(id)}/photos/order`, { ids }));
  }

  /** Catalogue des icônes des équipements (route publique). */
  icons(): Promise<IconDefinition[]> {
    return send(this.http.get<IconDefinition[]>('/icons'));
  }
}

function path(id: number): string {
  return `/admin/accommodations/${encodeURIComponent(String(id))}`;
}

function photoPath(id: number, photoId: number): string {
  return `${path(id)}/photos/${encodeURIComponent(String(photoId))}`;
}
