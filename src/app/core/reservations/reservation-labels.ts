import { SHORT_MONTHS, SHORT_WEEKDAYS } from '../format/months';
import {
  BillingMode,
  DeclineReason,
  MaintenanceReason,
  ManualSource,
  ReservationListItem,
  ReservationSource,
  ReservationStatus,
} from './reservations.model';

/**
 * Libellés et mises en forme des réservations, comme le template (admin-app.js : LABEL, BADGE,
 * SOURCES, range, fcfa…). Aucun calcul de prix : les montants viennent de l'API, ils sont
 * seulement écrits (« 395 000 FCFA »).
 */

/** Onglets de la liste, dans l'ordre du template. */
export const STATUS_TABS: readonly { readonly status: ReservationStatus | null; label: string }[] =
  [
    { status: null, label: 'Toutes' },
    { status: 'PENDING', label: 'À traiter' },
    { status: 'CONFIRMED', label: 'Confirmées' },
    { status: 'DECLINED', label: 'Refusées' },
    { status: 'CANCELLED', label: 'Annulées' },
    { status: 'EXPIRED', label: 'Expirées' },
  ];

/** Statut d'une réservation : « Nouvelle » pour une demande du site, « En attente » pour une saisie. */
export function statusLabel(reservation: Pick<ReservationListItem, 'status' | 'source'>): string {
  switch (reservation.status) {
    case 'PENDING':
      return reservation.source === 'WEBSITE' ? 'Nouvelle' : 'En attente';
    case 'CONFIRMED':
      return 'Confirmée';
    case 'DECLINED':
      return 'Refusée';
    case 'CANCELLED':
      return 'Annulée';
    case 'EXPIRED':
      return 'Expirée';
  }
}

/** Sources, dans l'ordre du template (SOURCES). */
export const SOURCE_LABELS: Readonly<Record<ReservationSource, string>> = {
  WEBSITE: 'Site',
  BOOKING: 'Booking.com',
  AIRBNB: 'Airbnb',
  WHATSAPP: 'WhatsApp',
  PHONE: 'Téléphone',
  EMAIL: 'E-mail',
  WALK_IN: 'Sur place',
  OTHER: 'Autre',
};

export const SOURCES = Object.keys(SOURCE_LABELS) as ReservationSource[];

/** Sources proposées à la saisie (WEBSITE réservée aux demandes du site). */
export const MANUAL_SOURCES = SOURCES.filter(
  (source): source is ManualSource => source !== 'WEBSITE',
);

/** Motifs de refus, avec les phrases du template. */
export const DECLINE_REASONS: readonly { readonly value: DeclineReason; label: string }[] = [
  { value: 'FULLY_BOOKED', label: 'Hébergement complet à ces dates' },
  { value: 'DATES_UNAVAILABLE', label: 'Dates non disponibles (travaux, fermeture)' },
  { value: 'CAPACITY_EXCEEDED', label: 'Nombre de personnes trop élevé' },
];

export const MAINTENANCE_REASONS: readonly { readonly value: MaintenanceReason; label: string }[] =
  [
    { value: 'WORKS', label: 'Travaux' },
    { value: 'UPKEEP', label: 'Entretien' },
    { value: 'CLOSURE', label: 'Fermeture' },
    { value: 'OTHER', label: 'Autre' },
  ];

/** Montant de l'API : « 395 000 FCFA » ; null : « Non renseigné ». */
export function amountLabel(amount: number | null, empty = 'Non renseigné'): string {
  if (amount === null) {
    return empty;
  }
  return `${String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0')}\u00a0FCFA`;
}

/** Prix d'un service : « 15 000 FCFA / nuit », « Sur demande ». */
export function extraPriceLabel(price: number | null, billing: BillingMode): string {
  if (price === null) {
    return 'Sur demande';
  }
  const unit = billing === 'PER_NIGHT' ? ' / nuit' : billing === 'PER_DAY' ? ' / jour' : '';
  return amountLabel(price) + unit;
}

/** Date AAAA-MM-JJ → nombres (sans fuseau : une date de séjour n'a pas d'heure). */
function dateParts(iso: string): { year: number; month: number; day: number; weekday: number } {
  const [year = 0, month = 1, day = 1] = iso.split('-').map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return { year, month, day, weekday };
}

/** « 12 déc. », avec l'année si ce n'est pas l'année en cours (`currentYear`). */
export function shortDate(iso: string, currentYear: number): string {
  const { year, month, day } = dateParts(iso);
  const text = `${day} ${SHORT_MONTHS[month - 1]}`;
  return year === currentYear ? text : `${text} ${year}`;
}

/** « ven. 12 déc. 2026 » (fiche : arrivée, départ). */
export function mediumDate(iso: string): string {
  const { year, month, day, weekday } = dateParts(iso);
  return `${SHORT_WEEKDAYS[weekday]} ${day} ${SHORT_MONTHS[month - 1]} ${year}`;
}

/** Séjour : « 12 → 15 déc. », « 28 nov. → 2 déc. », « 28 déc. 2026 → 2 janv. 2027 ». */
export function stayRange(checkIn: string, checkOut: string, currentYear: number): string {
  const start = dateParts(checkIn);
  const end = dateParts(checkOut);
  const startMonth = SHORT_MONTHS[start.month - 1];
  const endText = `${end.day} ${SHORT_MONTHS[end.month - 1]}`;
  if (start.year !== end.year) {
    return `${start.day} ${startMonth} ${start.year} → ${endText} ${end.year}`;
  }
  const year = end.year === currentYear ? '' : ` ${end.year}`;
  const first = start.month === end.month ? String(start.day) : `${start.day} ${startMonth}`;
  return `${first} → ${endText}${year}`;
}

export function nightsLabel(nights: number): string {
  return `${nights} ${nights > 1 ? 'nuits' : 'nuit'}`;
}

/** « 2 adultes, 1 enfant · 2 chambres ». */
export function guestsLabel(stay: { adults: number; children: number; roomCount: number }): string {
  const adults = `${stay.adults} ${stay.adults > 1 ? 'adultes' : 'adulte'}`;
  const children = stay.children
    ? `, ${stay.children} ${stay.children > 1 ? 'enfants' : 'enfant'}`
    : '';
  const rooms = stay.roomCount > 1 ? ` · ${stay.roomCount} chambres` : '';
  return adults + children + rooms;
}

/** Nom du client : « Aminata Diop » (le prénom est facultatif). */
export function guestName(guest: { firstName: string | null; lastName: string }): string {
  return [guest.firstName, guest.lastName].filter(Boolean).join(' ');
}

/** Sous le nom, dans la liste : « reçue le 8 déc. » (site) ou « saisie le 8 déc. ». */
export function receivedLabel(
  reservation: Pick<ReservationListItem, 'source' | 'createdAt'>,
  currentYear: number,
): string {
  const verb = reservation.source === 'WEBSITE' ? 'reçue' : 'saisie';
  return `${verb} le ${shortDate(reservation.createdAt.slice(0, 10), currentYear)}`;
}

/** Nuits sans assez de chambres (erreur NOT_ENOUGH_ROOMS ou fiche) : « 12 déc., 13 déc. ». */
export function conflictNights(
  conflicts: readonly Readonly<Record<string, string | number>>[],
  currentYear: number,
): string {
  const nights = [
    ...new Set(
      conflicts
        .map((conflict) => conflict['night'])
        .filter((night): night is string => typeof night === 'string'),
    ),
  ].sort();
  return nights.map((night) => shortDate(night, currentYear)).join(', ');
}
