import { FormControl, FormGroup } from '@angular/forms';
import { UnitCategory, unitCount, unitNoun } from '../../core/accommodations/units';
import { BatchDetail, UpdateBatchRequest } from '../../core/availability/availability.model';
import {
  AccommodationOption,
  CreateReservationRequest,
  GuestInput,
  Language,
  MaintenanceBlockRequest,
  MaintenanceReason,
  ManualSource,
  QuoteRequest,
  ReservationDetail,
  UpdateReservationRequest,
} from '../../core/reservations/reservations.model';

/**
 * Formulaire « Nouvelle réservation » / « Modifier la réservation » / « Indisponibilité », comme la
 * fenêtre du template : champs, contrôles avant l'envoi, corps des requêtes. Les contrôles ne
 * remplacent pas ceux de l'API (capacité, stock, chevauchements) : ses erreurs s'affichent sous
 * les champs.
 */

export type FormKind = 'reservation' | 'block';

export const NAME_MAX_LENGTH = 100;
export const OTHER_SOURCE_MAX_LENGTH = 100;
export const ARRIVAL_TIME_MAX_LENGTH = 50;
export const NOTE_MAX_LENGTH = 2000;
export const BLOCK_NOTE_MAX_LENGTH = 255;
/**
 * Chambres d'une réservation ou d'une indisponibilité : 1 à 20 (limite de l'API, contrôle avant
 * envoi). La liste proposée, elle, va au stock de l'hébergement (stayLimits).
 */
export const MAX_ROOMS = 20;
/** Plafond d'un montant (limite de l'API, attrape une faute de frappe). */
export const MAX_AMOUNT = 1_000_000_000;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^\+?[0-9][0-9 .-]{5,}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function reservationForm() {
  return new FormGroup({
    kind: new FormControl<FormKind>('reservation', { nonNullable: true }),
    accommodationId: new FormControl<number | null>(null),
    checkIn: new FormControl('', { nonNullable: true }),
    checkOut: new FormControl('', { nonNullable: true }),
    roomCount: new FormControl(1, { nonNullable: true }),
    adults: new FormControl(2, { nonNullable: true }),
    children: new FormControl(0, { nonNullable: true }),
    source: new FormControl<ManualSource>('BOOKING', { nonNullable: true }),
    otherSource: new FormControl('', { nonNullable: true }),
    status: new FormControl<'CONFIRMED' | 'PENDING'>('CONFIRMED', { nonNullable: true }),
    lastName: new FormControl('', { nonNullable: true }),
    firstName: new FormControl('', { nonNullable: true }),
    email: new FormControl('', { nonNullable: true }),
    phone: new FormControl('', { nonNullable: true }),
    country: new FormControl('', { nonNullable: true }),
    language: new FormControl<Language>('fr', { nonNullable: true }),
    arrivalTime: new FormControl('', { nonNullable: true }),
    /** Texte libre (« 395 000 ») : vide = calculé par l'API. */
    amount: new FormControl('', { nonNullable: true }),
    internalNote: new FormControl('', { nonNullable: true }),
    /** Réservation confirmée modifiée : renvoyer la lettre de confirmation mise à jour. */
    sendEmail: new FormControl(false, { nonNullable: true }),
    reason: new FormControl<MaintenanceReason>('WORKS', { nonNullable: true }),
  });
}

export type ReservationForm = ReturnType<typeof reservationForm>;
export type ReservationFormValue = ReturnType<ReservationForm['getRawValue']>;
export type FormField = Exclude<keyof ReservationFormValue, 'kind' | 'sendEmail'>;

/** Champs du formulaire, dans l'ordre d'affichage (focus sur la première erreur). */
export const FIELD_ORDER: readonly FormField[] = [
  'accommodationId',
  'checkIn',
  'checkOut',
  'source',
  'otherSource',
  'status',
  'reason',
  'roomCount',
  'adults',
  'children',
  'lastName',
  'firstName',
  'phone',
  'email',
  'country',
  'language',
  'arrivalTime',
  'amount',
  'internalNote',
];

/** Champ de l'API → champ du formulaire (erreurs VALIDATION_FAILED et métier). */
const API_FIELDS: Readonly<Record<string, FormField>> = {
  accommodationId: 'accommodationId',
  accommodationIds: 'accommodationId',
  checkIn: 'checkIn',
  from: 'checkIn',
  checkOut: 'checkOut',
  to: 'checkOut',
  roomCount: 'roomCount',
  quantity: 'roomCount',
  adults: 'adults',
  children: 'children',
  source: 'source',
  otherSource: 'otherSource',
  status: 'status',
  'guest.lastName': 'lastName',
  'guest.firstName': 'firstName',
  'guest.email': 'email',
  'guest.phone': 'phone',
  'guest.country': 'country',
  language: 'language',
  arrivalTime: 'arrivalTime',
  amount: 'amount',
  amountMode: 'amount',
  internalNote: 'internalNote',
  note: 'internalNote',
  reason: 'reason',
};

/** Champ du formulaire d'une erreur de l'API (« guest.email » → email), sinon null. */
export function formFieldOf(apiField: string): FormField | null {
  return API_FIELDS[apiField] ?? null;
}

/** Montant tapé (« 395 000 », « 395000 ») → nombre ; vide → null ; incorrect → NaN. */
export function parseAmount(text: string): number | null {
  const compact = text.replace(/[\s\u00a0\u202f.]/g, '').replace(/FCFA$/i, '');
  if (!compact) {
    return null;
  }
  return /^\d{1,10}$/.test(compact) ? Number(compact) : Number.NaN;
}

function trimmed(value: string): string | null {
  const text = value.trim();
  return text ? text : null;
}

/** Erreurs du formulaire avant l'envoi (phrases françaises), par champ. */
export function formErrors(value: ReservationFormValue): Partial<Record<FormField, string>> {
  const errors: Partial<Record<FormField, string>> = {};
  if (value.accommodationId === null) {
    errors.accommodationId = "Choisissez l'hébergement.";
  }
  const isBlock = value.kind === 'block';
  if (!DATE.test(value.checkIn)) {
    errors.checkIn = isBlock ? 'Indiquez la 1re nuit.' : "Indiquez la date d'arrivée.";
  }
  if (!DATE.test(value.checkOut)) {
    errors.checkOut = isBlock ? 'Indiquez la date de réouverture.' : 'Indiquez la date de départ.';
  } else if (DATE.test(value.checkIn) && value.checkOut <= value.checkIn) {
    errors.checkOut = isBlock
      ? 'La réouverture doit suivre la 1re nuit.'
      : "La date de départ doit suivre l'arrivée.";
  }
  if (!Number.isInteger(value.roomCount) || value.roomCount < 1 || value.roomCount > MAX_ROOMS) {
    errors.roomCount = `Entre 1 et ${MAX_ROOMS} chambres.`;
  }
  if (isBlock) {
    if (value.internalNote.trim().length > BLOCK_NOTE_MAX_LENGTH) {
      errors.internalNote = `${BLOCK_NOTE_MAX_LENGTH} caractères au plus.`;
    }
    return errors;
  }
  if (!Number.isInteger(value.adults) || value.adults < 1) {
    errors.adults = 'Au moins 1 adulte.';
  }
  if (!Number.isInteger(value.children) || value.children < 0) {
    errors.children = 'Nombre incorrect.';
  }
  if (value.source === 'OTHER' && !value.otherSource.trim()) {
    errors.otherSource = 'Précisez la provenance.';
  } else if (value.otherSource.trim().length > OTHER_SOURCE_MAX_LENGTH) {
    errors.otherSource = `${OTHER_SOURCE_MAX_LENGTH} caractères au plus.`;
  }
  if (!value.lastName.trim()) {
    errors.lastName = 'Indiquez le nom du client.';
  } else if (value.lastName.trim().length > NAME_MAX_LENGTH) {
    errors.lastName = `${NAME_MAX_LENGTH} caractères au plus.`;
  }
  if (value.firstName.trim().length > NAME_MAX_LENGTH) {
    errors.firstName = `${NAME_MAX_LENGTH} caractères au plus.`;
  }
  if (value.email.trim() && !EMAIL.test(value.email.trim())) {
    errors.email = 'Adresse e-mail invalide.';
  }
  if (value.phone.trim() && !PHONE.test(value.phone.trim())) {
    errors.phone = 'Numéro de téléphone invalide.';
  }
  if (value.country.trim().length > NAME_MAX_LENGTH) {
    errors.country = `${NAME_MAX_LENGTH} caractères au plus.`;
  }
  if (value.arrivalTime.trim().length > ARRIVAL_TIME_MAX_LENGTH) {
    errors.arrivalTime = `${ARRIVAL_TIME_MAX_LENGTH} caractères au plus.`;
  }
  const amount = parseAmount(value.amount);
  if (Number.isNaN(amount)) {
    errors.amount = 'Indiquez un montant en chiffres, ou laissez vide.';
  } else if (amount !== null && amount > MAX_AMOUNT) {
    errors.amount = 'Montant trop élevé.';
  }
  if (value.internalNote.trim().length > NOTE_MAX_LENGTH) {
    errors.internalNote = `${NOTE_MAX_LENGTH} caractères au plus.`;
  }
  return errors;
}

function guestOf(value: ReservationFormValue): GuestInput {
  return {
    lastName: value.lastName.trim(),
    firstName: trimmed(value.firstName),
    email: trimmed(value.email),
    phone: trimmed(value.phone),
    country: trimmed(value.country),
  };
}

/** POST /admin/reservations : montant vide = calculé par l'API (champ absent). */
export function createRequest(value: ReservationFormValue): CreateReservationRequest {
  const amount = parseAmount(value.amount);
  return {
    accommodationId: value.accommodationId ?? 0,
    checkIn: value.checkIn,
    checkOut: value.checkOut,
    roomCount: value.roomCount,
    adults: value.adults,
    children: value.children,
    guest: guestOf(value),
    source: value.source,
    otherSource: value.source === 'OTHER' ? trimmed(value.otherSource) : null,
    status: value.status,
    ...(amount === null ? {} : { amount }),
    language: value.language,
    arrivalTime: trimmed(value.arrivalTime),
    internalNote: trimmed(value.internalNote),
  };
}

/** Valeurs du formulaire pour modifier une réservation. */
export function formValueOf(reservation: ReservationDetail): Partial<ReservationFormValue> {
  return {
    kind: 'reservation',
    accommodationId: reservation.accommodation.id,
    checkIn: reservation.checkIn,
    checkOut: reservation.checkOut,
    roomCount: reservation.roomCount,
    adults: reservation.adults,
    children: reservation.children,
    source: reservation.source === 'WEBSITE' ? 'BOOKING' : reservation.source,
    otherSource: reservation.otherSource ?? '',
    lastName: reservation.guest.lastName,
    firstName: reservation.guest.firstName ?? '',
    email: reservation.guest.email ?? '',
    phone: reservation.guest.phone ?? '',
    country: reservation.guest.country ?? '',
    language: reservation.language,
    arrivalTime: reservation.arrivalTime ?? '',
    amount:
      reservation.amountIsManual && reservation.amount !== null ? String(reservation.amount) : '',
    sendEmail: false,
  };
}

/**
 * PATCH /admin/reservations/:reference : seulement les champs changés. Montant vide alors qu'il
 * était saisi à la main → retour au calcul de l'API (amountMode CALCULATED) ; un nombre → montant
 * saisi à la main. La provenance ne change que pour une saisie manuelle.
 */
export function updateRequest(
  reservation: ReservationDetail,
  value: ReservationFormValue,
): UpdateReservationRequest {
  const request: Record<string, unknown> = {};
  const same = <T>(a: T, b: T) => a === b;
  if (!same(value.accommodationId, reservation.accommodation.id)) {
    request['accommodationId'] = value.accommodationId;
  }
  for (const key of ['checkIn', 'checkOut', 'roomCount', 'adults', 'children'] as const) {
    if (!same<unknown>(value[key], reservation[key])) {
      request[key] = value[key];
    }
  }
  const guest = guestOf(value);
  const guestChanges: Record<string, unknown> = {};
  for (const key of ['lastName', 'firstName', 'email', 'phone', 'country'] as const) {
    const before = reservation.guest[key] ?? null;
    const after = guest[key] ?? null;
    if (before !== after) {
      guestChanges[key] = after;
    }
  }
  if (Object.keys(guestChanges).length) {
    request['guest'] = guestChanges;
  }
  if (reservation.isManual) {
    if (value.source !== reservation.source) {
      request['source'] = value.source;
    }
    const otherSource = value.source === 'OTHER' ? trimmed(value.otherSource) : null;
    if (otherSource !== reservation.otherSource) {
      request['otherSource'] = otherSource;
    }
  }
  if (value.language !== reservation.language) {
    request['language'] = value.language;
  }
  const arrivalTime = trimmed(value.arrivalTime);
  if (arrivalTime !== reservation.arrivalTime) {
    request['arrivalTime'] = arrivalTime;
  }
  const amount = parseAmount(value.amount);
  if (amount === null) {
    if (reservation.amountIsManual) {
      request['amountMode'] = 'CALCULATED';
    }
  } else if (!reservation.amountIsManual || amount !== reservation.amount) {
    request['amount'] = amount;
  }
  if (reservation.status === 'CONFIRMED' && value.sendEmail) {
    request['sendEmail'] = true;
  }
  return request as UpdateReservationRequest;
}

/** Une modification à envoyer ? (`sendEmail` seul ne compte pas). */
export function hasChanges(request: UpdateReservationRequest): boolean {
  return Object.keys(request).some((key) => key !== 'sendEmail');
}

/** POST /admin/availability/changes (BLOCK_MAINTENANCE). */
export function blockRequest(value: ReservationFormValue): MaintenanceBlockRequest {
  return {
    accommodationId: value.accommodationId ?? 0,
    from: value.checkIn,
    to: value.checkOut,
    quantity: value.roomCount,
    reason: value.reason,
    note: trimmed(value.internalNote),
  };
}

/** Valeurs du formulaire pour modifier une indisponibilité (lot MAINTENANCE). */
export function batchFormValue(batch: BatchDetail): Partial<ReservationFormValue> {
  return {
    kind: 'block',
    accommodationId: batch.accommodations[0]?.id ?? null,
    checkIn: batch.from,
    checkOut: batch.to,
    roomCount: batch.quantity ?? 1,
    reason: batch.reason ?? 'WORKS',
    internalNote: batch.note ?? '',
  };
}

/** Lot commencé : seules la réouverture, le motif et la note se changent (règle de l'API). */
export function isStarted(batch: Pick<BatchDetail, 'status'>): boolean {
  return batch.status !== 'UPCOMING';
}

/** Contrôle propre à un lot commencé : la réouverture n'est pas avant aujourd'hui. */
export function batchErrors(
  batch: Pick<BatchDetail, 'status'>,
  value: ReservationFormValue,
  today: string,
): Partial<Record<FormField, string>> {
  if (isStarted(batch) && DATE.test(value.checkOut) && value.checkOut < today) {
    return { checkOut: "La réouverture ne peut pas être avant aujourd'hui." };
  }
  return {};
}

/**
 * PATCH /admin/availability/batches/:id : seulement les champs changés, et seulement ceux
 * permis (lot commencé : réouverture, motif, note ; lot sur plusieurs hébergements : ceux-ci ne
 * se changent pas ici).
 */
export function batchUpdateRequest(
  batch: BatchDetail,
  value: ReservationFormValue,
): UpdateBatchRequest {
  const request: Record<string, unknown> = {};
  const started = isStarted(batch);
  const single = batch.accommodations.length === 1 ? batch.accommodations[0] : undefined;
  if (!started && single && value.accommodationId !== null && value.accommodationId !== single.id) {
    request['accommodationIds'] = [value.accommodationId];
  }
  if (!started && value.checkIn !== batch.from) {
    request['from'] = value.checkIn;
  }
  if (value.checkOut !== batch.to) {
    request['to'] = value.checkOut;
  }
  if (!started && value.roomCount !== batch.quantity) {
    request['quantity'] = value.roomCount;
  }
  if (value.reason !== batch.reason) {
    request['reason'] = value.reason;
  }
  const note = trimmed(value.internalNote);
  if (note !== batch.note) {
    request['note'] = note;
  }
  return request as UpdateBatchRequest;
}

/**
 * Devis à demander pour l'estimation, ou null : hébergement hors ligne (le devis public ne le
 * connaît pas), dates ou personnes incomplètes, montant saisi à la main (il reste prioritaire).
 */
export function quoteRequestOf(
  value: ReservationFormValue,
  accommodation: AccommodationOption | undefined,
  extras: readonly string[],
): QuoteRequest | null {
  if (
    value.kind !== 'reservation' ||
    !accommodation?.isPublished ||
    parseAmount(value.amount) !== null ||
    !DATE.test(value.checkIn) ||
    !DATE.test(value.checkOut) ||
    value.checkOut <= value.checkIn ||
    !(value.adults >= 1) ||
    !(value.children >= 0) ||
    !(value.roomCount >= 1)
  ) {
    return null;
  }
  return {
    accommodation: accommodation.slug,
    checkIn: value.checkIn,
    checkOut: value.checkOut,
    roomCount: value.roomCount,
    adults: value.adults,
    children: value.children,
    extras,
  };
}

/** Aujourd'hui à Dakar (UTC toute l'année), AAAA-MM-JJ. */
export function todayInDakar(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** Lendemain d'une date AAAA-MM-JJ (départ proposé après l'arrivée). */
export function nextDay(iso: string): string {
  const [year = 0, month = 1, day = 1] = iso.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
}

/** Personnes proposées quand l'API ne donne pas la capacité d'un hébergement. */
export const MAX_GUESTS = 20;

/** Plafonds de la saisie pour l'hébergement choisi. */
export interface StayLimits {
  /**
   * Chambres : le stock de l'hébergement (1 pour un studio) ; sans hébergement choisi, le plus
   * grand stock des hébergements de l'API.
   */
  readonly rooms: number;
  /** Personnes : capacité par chambre × chambres demandées. */
  readonly adults: number;
  readonly children: number;
}

/**
 * Plafonds lus dans `GET /admin/accommodations/options` (stock, capacités par chambre).
 * Chambres : de 1 au stock de l'hébergement choisi ; sans hébergement choisi, de 1 au plus grand
 * stock des `options` (jamais un nombre écrit en dur ; 1 tant que la liste n'est pas arrivée).
 * Personnes sans hébergement choisi, ou sans ces champs : les limites générales de l'API.
 */
export function stayLimits(
  option: Pick<AccommodationOption, 'stock' | 'maxAdults' | 'maxChildren'> | undefined,
  roomCount: number,
  options: readonly Pick<AccommodationOption, 'stock'>[] = [],
): StayLimits {
  const rooms = stockOf(option) ?? Math.max(1, ...options.map((item) => stockOf(item) ?? 1));
  const count = Math.min(Math.max(1, Number.isInteger(roomCount) ? roomCount : 1), rooms);
  const perRoom = (value: number | undefined, min: number) =>
    value !== undefined && Number.isInteger(value) && value >= min ? value * count : MAX_GUESTS;
  return {
    rooms,
    adults: perRoom(option?.maxAdults, 1),
    children: perRoom(option?.maxChildren, 0),
  };
}

/** Stock utilisable d'un hébergement (entier ≥ 1, au plus la limite de l'API), sinon null. */
function stockOf(option: Pick<AccommodationOption, 'stock'> | undefined): number | null {
  return option && Number.isInteger(option.stock) && option.stock >= 1
    ? Math.min(option.stock, MAX_ROOMS)
    : null;
}

/** Choix d'une liste : de `min` à `max`, plus la valeur actuelle si elle dépasse (modification). */
export function numberChoices(min: number, max: number, current: number): number[] {
  const values = Array.from({ length: Math.max(0, max - min + 1) }, (_, index) => min + index);
  return Number.isInteger(current) && current > max ? [...values, current] : values;
}

/** Valeurs au-dessus des plafonds de l'hébergement (nouvelle saisie), accordées à sa catégorie. */
export function limitErrors(
  value: Pick<ReservationFormValue, 'kind' | 'roomCount' | 'adults' | 'children'>,
  limits: StayLimits,
  category: UnitCategory = null,
): Partial<Record<FormField, string>> {
  const errors: Partial<Record<FormField, string>> = {};
  if (value.roomCount > limits.rooms) {
    errors.roomCount = `Au plus ${unitCount(limits.rooms, category)} pour cet hébergement.`;
  }
  // « ces chambres », « cette chambre », « ce studio ».
  const these =
    value.roomCount > 1
      ? `ces ${unitNoun(category, 2)}`
      : category === 'STUDIO'
        ? 'ce studio'
        : 'cette chambre';
  if (value.kind === 'reservation') {
    if (value.adults > limits.adults) {
      errors.adults = `Au plus ${limits.adults} ${limits.adults > 1 ? 'adultes' : 'adulte'} pour ${these}.`;
    }
    if (value.children > limits.children) {
      errors.children = limits.children
        ? `Au plus ${limits.children} ${limits.children > 1 ? 'enfants' : 'enfant'} pour ${these}.`
        : "Pas d'enfant dans cet hébergement.";
    }
  }
  return errors;
}

/** Montant affiché dans le champ : « 135 000 » (espaces insécables, comme les montants affichés). */
export function amountText(amount: number): string {
  return String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}
