import {
  amountLabel,
  conflictNights,
  extraPriceLabel,
  guestName,
  guestsLabel,
  mediumDate,
  nightsLabel,
  receivedLabel,
  statusLabel,
} from '../../core/reservations/reservation-labels';
import { isActionAllowed } from '../../core/reservations/reservation-rules';
import { ExtraLine, ReservationDetail } from '../../core/reservations/reservations.model';

/** Ce que montre la carte « Votre réponse » / « Suivi » (template : siteNew, manualNew, isDone). */
export type DecisionMode = 'site-new' | 'manual-new' | 'done';

export interface ExtraLineView {
  readonly name: string;
  readonly detail: string;
  readonly amount: string;
}

/**
 * Textes de la fiche, comme le template (admin-app.js, objet `d`) : ligne d'origine, état,
 * montants. Rien n'est calculé : montants et disponibilités viennent de l'API.
 */
export function reservationView(reservation: ReservationDetail, currentYear: number) {
  const isSite = reservation.source === 'WEBSITE';
  const language = reservation.language === 'en' ? 'anglais' : 'français';
  const country = reservation.guest.country;
  const mode: DecisionMode =
    reservation.status !== 'PENDING' ? 'done' : isSite ? 'site-new' : 'manual-new';
  const conflicts = reservation.availability?.sufficient === false;
  return {
    reference: reservation.reference,
    client: guestName(reservation.guest),
    received: receivedLabel(reservation, currentYear),
    status: statusLabel(reservation),
    statusClass: `badge badge--${
      reservation.status === 'PENDING' && !isSite ? 'waiting' : reservation.status.toLowerCase()
    }`,
    email: reservation.guest.email,
    phone: reservation.guest.phone,
    phoneLink: reservation.guest.phone ? `tel:${reservation.guest.phone.replace(/\s/g, '')}` : null,
    origin: isSite
      ? [country, `demande faite sur le site en ${language}`].filter(Boolean).join(' · ')
      : [`Via ${reservation.sourceLabel}`, 'saisie par la réception', country]
          .filter(Boolean)
          .join(' · '),
    accommodation: reservation.accommodation.nameFr,
    checkIn: mediumDate(reservation.checkIn),
    checkOut: mediumDate(reservation.checkOut),
    nights: nightsLabel(reservation.nights),
    guests: guestsLabel(reservation),
    // Texte libre du client, affiché tel quel (jamais converti en heure).
    arrivalTime: reservation.arrivalTime?.trim() || 'Non précisée',
    language: language[0]!.toUpperCase() + language.slice(1),
    amount: amountLabel(reservation.amount),
    /** Montant saisi à la main qui diffère des tarifs : « D'après les tarifs : … ». */
    calculated:
      reservation.amountIsManual &&
      reservation.calculatedAmount !== null &&
      reservation.calculatedAmount !== reservation.amount
        ? `D'après les tarifs : ${amountLabel(reservation.calculatedAmount)}`
        : null,
    amountNote: reservation.amountIsManual ? 'Saisi à la main' : null,
    extras: reservation.extras.map(extraLineView),
    message: reservation.message?.trim() || null,
    mode,
    actionTitle: mode === 'done' ? 'Suivi' : 'Votre réponse',
    doneText: doneText(reservation),
    resetLabel: isSite ? 'Remettre en « nouvelle »' : 'Remettre en attente',
    /** Demande expirée : aucune action sur la réservation (écrire au client et la note restent). */
    expired: reservation.status === 'EXPIRED',
    conflict: conflicts
      ? `Attention : ${reservation.accommodation.category === 'STUDIO' ? "le studio n'est pas libre" : "il n'y a pas assez de chambres libres"} pour confirmer (nuits du ${conflictNights(
          reservation.availability?.conflicts ?? [],
          currentYear,
        )}).`
      : null,
    languageName: language,
    /** Actions absentes, expliquées (règles de l'API) ; null s'il n'y a rien à dire. */
    unavailable: unavailableText(reservation),
    canConfirm: isActionAllowed('confirm', reservation),
    /** Toute réservation en attente, saisie comprise (l'API le permet), e-mail proposé. */
    canDecline: isActionAllowed('decline', reservation),
    canCancel: isActionAllowed('cancel', reservation),
    canReset: isActionAllowed('resetToPending', reservation),
    canUpdate: isActionAllowed('update', reservation),
    canRemove: isActionAllowed('remove', reservation),
  };
}

export type ReservationView = ReturnType<typeof reservationView>;

function unavailableText(reservation: ReservationDetail): string | null {
  if (reservation.status === 'EXPIRED') {
    return null;
  }
  const isSite = reservation.source === 'WEBSITE';
  const reasons = [
    isActionAllowed('update', reservation)
      ? null
      : `Pour la modifier, remettez-la d'abord ${isSite ? 'en « nouvelle »' : 'en attente'}.`,
    isSite ? 'Une demande du site ne se supprime pas : refusez-la ou annulez-la.' : null,
  ].filter((reason): reason is string => reason !== null);
  return reasons.length ? reasons.join(' ') : null;
}

function doneText(reservation: ReservationDetail): string {
  const isSite = reservation.source === 'WEBSITE';
  switch (reservation.status) {
    case 'CONFIRMED':
      return isSite
        ? 'Séjour confirmé : les dates sont bloquées dans les disponibilités.'
        : `Réservation confirmée (${reservation.sourceLabel}) : dates bloquées dans les disponibilités.`;
    case 'DECLINED':
      return 'Demande refusée.';
    case 'CANCELLED':
      return 'Séjour annulé : les dates sont de nouveau libres.';
    case 'EXPIRED':
      return 'Demande expirée : le séjour est passé sans réponse.';
    case 'PENDING':
      return '';
  }
}

function extraLineView(line: ExtraLine): ExtraLineView {
  const quantity =
    line.quantity !== null && line.billing !== 'FLAT'
      ? ` × ${line.quantity} ${line.billing === 'PER_NIGHT' ? 'nuit(s)' : 'jour(s)'}`
      : '';
  return {
    name: line.nameFr,
    detail: extraPriceLabel(line.unitPrice, line.billing) + quantity,
    amount: line.onRequest ? 'Sur demande' : amountLabel(line.amount, 'Sans montant'),
  };
}
