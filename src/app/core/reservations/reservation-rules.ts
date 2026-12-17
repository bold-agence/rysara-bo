import { ReservationSource, ReservationStatus } from './reservations.model';

/**
 * Actions permises selon le statut et la source, miroir de rysara-api
 * (src/reservations/reservation-rules.ts, isActionAllowed) : le back-office n'affiche que les
 * boutons qui ont un sens ; l'API reste la seule vraie protection.
 * - confirmer, refuser : en attente ;
 * - annuler : confirmée, ou saisie manuelle en attente ;
 * - remettre en attente : confirmée, refusée ou annulée (pas une expirée : elle expirerait de
 *   nouveau) ;
 * - modifier (séjour, client, montant, services) : en attente ou confirmée ;
 * - supprimer : saisie manuelle seulement (une demande du site se refuse ou s'annule).
 * Une demande expirée (EXPIRED) n'a donc plus aucune action, sauf la suppression d'une saisie.
 */
export type ReservationAction =
  'confirm' | 'decline' | 'cancel' | 'resetToPending' | 'update' | 'remove';

export function isActionAllowed(
  action: ReservationAction,
  reservation: { status: ReservationStatus; source: ReservationSource },
): boolean {
  const { status, source } = reservation;
  switch (action) {
    case 'confirm':
    case 'decline':
      return status === 'PENDING';
    case 'cancel':
      return status === 'CONFIRMED' || (status === 'PENDING' && source !== 'WEBSITE');
    case 'resetToPending':
      return status === 'CONFIRMED' || status === 'DECLINED' || status === 'CANCELLED';
    case 'update':
      return status === 'PENDING' || status === 'CONFIRMED';
    case 'remove':
      return source !== 'WEBSITE';
  }
}

/** Référence d'une réservation (« RY-0001 ») : celle de l'API (REFERENCE_PATTERN). */
export const REFERENCE_PATTERN = /^RY-[0-9]{4,9}$/;

/** Référence lue dans l'adresse : en majuscules (« ry-0001 » ouvre RY-0001), sinon null. */
export function normalizeReference(value: string): string | null {
  const reference = value.trim().toUpperCase();
  return REFERENCE_PATTERN.test(reference) ? reference : null;
}
