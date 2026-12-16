import { Injectable, inject } from '@angular/core';
import { ReservationsApi } from './reservations-api';
import { AccommodationOption, PublicExtra } from './reservations.model';

/**
 * Listes des filtres et de la saisie, chargées une fois puis gardées en mémoire :
 * - hébergements (`GET /admin/accommodations/options`) : tous, avec leur id, leur catégorie
 *   (chambre ou studio) et s'ils sont en ligne ;
 * - services en ligne (`GET /extras`).
 * Un échec n'est pas gardé : l'appel suivant redemande à l'API.
 */
@Injectable({ providedIn: 'root' })
export class ReservationLookupsService {
  private readonly api = inject(ReservationsApi);
  private accommodationsPending: Promise<AccommodationOption[]> | null = null;
  private extrasPending: Promise<PublicExtra[]> | null = null;

  /** Rejette une ApiError si l'API n'a pas répondu. */
  accommodations(): Promise<AccommodationOption[]> {
    this.accommodationsPending ??= this.api.accommodationOptions().catch((error: unknown) => {
      this.accommodationsPending = null;
      throw error;
    });
    return this.accommodationsPending;
  }

  /** Rejette une ApiError si l'API n'a pas répondu. */
  extras(): Promise<PublicExtra[]> {
    this.extrasPending ??= this.api.publicExtras().catch((error: unknown) => {
      this.extrasPending = null;
      throw error;
    });
    return this.extrasPending;
  }
}
