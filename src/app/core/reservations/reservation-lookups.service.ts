import { Injectable, inject } from '@angular/core';
import { ReservationsApi } from './reservations-api';
import { AccommodationOption, PublicExtra, PublishedAccommodation } from './reservations.model';

/**
 * Listes des filtres et de la saisie, chargées une fois puis gardées en mémoire :
 * - hébergements (`GET /admin/accommodations/options`) : tous, avec leur id et s'ils sont en ligne,
 *   et leur catégorie (chambre ou studio) tirée de la liste publique `GET /accommodations`, que
 *   les options n'envoient pas (un échec de cette liste ne bloque rien : catégorie inconnue) ;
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
    this.accommodationsPending ??= Promise.all([
      this.api.accommodationOptions(),
      this.api.publishedAccommodations().catch(() => []),
    ])
      .then(([options, published]) => withCategories(options, published))
      .catch((error: unknown) => {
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

/**
 * Catégorie de chaque option : celle de l'API si elle l'envoie un jour, sinon celle de la liste
 * publique (même slug), sinon « chambre » si le stock dépasse 1 (un studio n'en a qu'un), sinon
 * null (hébergement masqué d'une seule unité).
 */
export function withCategories(
  options: readonly AccommodationOption[],
  published: readonly PublishedAccommodation[],
): AccommodationOption[] {
  const bySlug = new Map(published.map(({ slug, category }) => [slug, category]));
  return options.map((option) => ({
    ...option,
    category: option.category ?? bySlug.get(option.slug) ?? (option.stock > 1 ? 'ROOM' : null),
  }));
}
