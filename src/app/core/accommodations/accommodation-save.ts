import { mediumDay } from '../availability/availability-dates';
import { ApiError, toApiError } from '../http/api-error';
import {
  AccommodationDraft,
  DRAFT_PARTS,
  DraftErrors,
  DraftPart,
  amenitiesRequest,
  contentRequest,
  photoSteps,
  pricingRequest,
} from './accommodation-draft';
import { AccommodationsApi } from './accommodations-api';
import { AdminAccommodation } from './accommodations.model';

/** Échec d'une partie : l'erreur de l'API, et la photo en cause s'il y en a une. */
export interface PartFailure {
  readonly error: ApiError;
  readonly photoId?: number;
}

export interface SaveOutcome {
  /** Dernier état renvoyé par l'API (celui d'avant si rien n'est passé). */
  readonly accommodation: AdminAccommodation;
  readonly failures: ReadonlyMap<DraftPart, PartFailure>;
}

type SaveApi = Pick<
  AccommodationsApi,
  | 'updateContent'
  | 'updateAmenities'
  | 'updatePricing'
  | 'updatePhoto'
  | 'removePhoto'
  | 'reorderPhotos'
>;

/**
 * Enregistre les parties demandées, une requête après l'autre (l'API n'a pas d'enregistrement
 * groupé). Une partie en échec n'arrête pas les suivantes : ce qui est passé reste enregistré.
 * Dans la partie photos, la première requête refusée arrête les autres.
 */
export async function saveDraft(
  api: SaveApi,
  source: AdminAccommodation,
  draft: AccommodationDraft,
  parts: readonly DraftPart[],
): Promise<SaveOutcome> {
  const failures = new Map<DraftPart, PartFailure>();
  let latest = source;
  const { id } = source;

  for (const part of DRAFT_PARTS.filter((candidate) => parts.includes(candidate))) {
    let photoId: number | undefined;
    try {
      if (part === 'content') {
        const request = contentRequest(latest, draft);
        latest = request ? await api.updateContent(id, request) : latest;
      } else if (part === 'amenities') {
        latest = await api.updateAmenities(id, amenitiesRequest(draft));
      } else if (part === 'pricing') {
        const request = pricingRequest(latest, draft);
        latest = request ? await api.updatePricing(id, request) : latest;
      } else {
        for (const step of photoSteps(latest, draft)) {
          if (step.kind === 'remove') {
            latest = await api.removePhoto(id, step.photoId);
          } else if (step.kind === 'update') {
            photoId = step.photoId;
            latest = await api.updatePhoto(id, step.photoId, step.request);
          } else {
            latest = await api.reorderPhotos(id, step.ids);
          }
        }
      }
    } catch (error) {
      failures.set(part, {
        error: toApiError(error),
        ...(photoId === undefined ? {} : { photoId }),
      });
    }
  }
  return { accommodation: latest, failures };
}

/**
 * Erreurs de champ d'une partie refusée, avec les clés du brouillon : les champs d'une photo
 * (`altFr`) deviennent `photos.15.altFr`.
 */
export function failureFieldErrors(part: DraftPart, failure: PartFailure): DraftErrors {
  const errors: Record<string, string> = {};
  for (const [field, code] of Object.entries(failure.error.fields)) {
    const key =
      part === 'photos' && failure.photoId !== undefined
        ? `photos.${failure.photoId}.${field}`
        : field;
    errors[key] = code;
  }
  return errors;
}

/** Nombre de nuits citées avant « et N autres nuits ». */
const LISTED_NIGHTS = 3;

/** Phrase d'une partie refusée, affichée en tête de sa carte. */
export function failureMessage(part: DraftPart, failure: PartFailure): string {
  const { error } = failure;
  if (error.code === 'BELOW_CONFIRMED_RESERVATIONS') {
    return stockConflictMessage(error.conflicts);
  }
  if (part === 'photos' && error.code === 'ACCOMMODATION_INCOMPLETE') {
    return 'Un hébergement en ligne garde au moins une photo : masquez-le avant de retirer la dernière.';
  }
  if (error.code === 'VALIDATION_FAILED' && Object.keys(error.fields).length) {
    return 'Vérifiez les champs signalés.';
  }
  return error.message;
}

/** « Des réservations confirmées occupent déjà 3 chambres le sam. 20 déc. 2026, … ». */
export function stockConflictMessage(
  conflicts: readonly Readonly<Record<string, string | number>>[],
): string {
  const nights = conflicts.flatMap(({ night, confirmed }) =>
    typeof night === 'string' && typeof confirmed === 'number' ? [{ night, confirmed }] : [],
  );
  if (!nights.length) {
    return 'Impossible : des réservations confirmées occupent déjà ces chambres.';
  }
  const listed = nights
    .slice(0, LISTED_NIGHTS)
    .map(
      ({ night, confirmed }) =>
        `${confirmed} chambre${confirmed > 1 ? 's' : ''} le ${mediumDay(night)}`,
    )
    .join(', ');
  const others = nights.length - LISTED_NIGHTS;
  const more =
    others > 0 ? ` et ${others} autre${others > 1 ? 's' : ''} nuit${others > 1 ? 's' : ''}` : '';
  return `Stock trop bas : des réservations confirmées occupent déjà ${listed}${more}.`;
}
