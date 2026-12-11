import { Params } from '@angular/router';
import { SOURCES } from './reservation-labels';
import { ReservationQuery, ReservationSource, ReservationStatus } from './reservations.model';

/**
 * Filtres de la liste, gardés dans l'adresse (`/reservations?status=PENDING&q=diop&page=2`) : le
 * bouton Retour, un rechargement ou un lien partagé retrouvent la même vue. Une valeur incorrecte
 * dans l'adresse est ignorée (filtre vide), jamais envoyée à l'API.
 */
export interface ReservationFilters {
  readonly status: ReservationStatus | null;
  readonly source: ReservationSource | null;
  readonly accommodationId: number | null;
  /** Séjours qui chevauchent la période [from, to). */
  readonly from: string | null;
  readonly to: string | null;
  readonly q: string;
  readonly page: number;
}

/** Réservations par page (défaut de l'API). */
export const PER_PAGE = 25;

/** Recherche : 100 caractères au plus (limite de l'API). */
export const SEARCH_MAX_LENGTH = 100;

export const EMPTY_FILTERS: ReservationFilters = {
  status: null,
  source: null,
  accommodationId: null,
  from: null,
  to: null,
  q: '',
  page: 1,
};

const STATUSES: readonly ReservationStatus[] = ['PENDING', 'CONFIRMED', 'DECLINED', 'CANCELLED'];
const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

function text(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[]): T | null {
  return allowed.find((item) => item === value) ?? null;
}

function positiveInt(value: unknown, max: number): number | null {
  const raw = text(value);
  if (!raw || !/^\d{1,9}$/.test(raw)) {
    return null;
  }
  const number = Number(raw);
  return number >= 1 && number <= max ? number : null;
}

function date(value: unknown): string | null {
  const raw = text(value);
  return raw && DATE.test(raw) ? raw : null;
}

/** Filtres lus dans l'adresse. */
export function filtersFromParams(params: Params): ReservationFilters {
  return {
    status: oneOf(params['status'], STATUSES),
    source: oneOf(params['source'], SOURCES),
    accommodationId: positiveInt(params['accommodation'], 2_147_483_647),
    from: date(params['from']),
    to: date(params['to']),
    q: (text(params['q']) ?? '').trim().slice(0, SEARCH_MAX_LENGTH),
    page: positiveInt(params['page'], 100_000) ?? 1,
  };
}

/** Paramètres de l'adresse (valeurs vides retirées, page 1 implicite). */
export function filtersToParams(filters: ReservationFilters): Params {
  const params: Params = {};
  if (filters.status) params['status'] = filters.status;
  if (filters.source) params['source'] = filters.source;
  if (filters.accommodationId) params['accommodation'] = String(filters.accommodationId);
  if (filters.from) params['from'] = filters.from;
  if (filters.to) params['to'] = filters.to;
  if (filters.q) params['q'] = filters.q;
  if (filters.page > 1) params['page'] = String(filters.page);
  return params;
}

/** Requête envoyée à l'API. */
export function filtersToQuery(filters: ReservationFilters): ReservationQuery {
  return {
    status: filters.status ?? undefined,
    source: filters.source ?? undefined,
    accommodationId: filters.accommodationId ?? undefined,
    from: filters.from ?? undefined,
    to: filters.to ?? undefined,
    q: filters.q || undefined,
    page: filters.page,
    perPage: PER_PAGE,
  };
}

/** Période incohérente (fin avant le début) : la liste n'est pas demandée. */
export function periodError(filters: Pick<ReservationFilters, 'from' | 'to'>): string | null {
  return filters.from && filters.to && filters.to < filters.from
    ? 'La date de fin doit suivre la date de début.'
    : null;
}

/** Un filtre change : retour à la première page. */
export function withFilter(
  filters: ReservationFilters,
  change: Partial<Omit<ReservationFilters, 'page'>>,
): ReservationFilters {
  return { ...filters, ...change, page: 1 };
}

/** Nombre de pages d'une liste (au moins 1). */
export function pageCount(total: number): number {
  return Math.max(1, Math.ceil(total / PER_PAGE));
}

/** « 26–50 sur 73 réservations ». */
export function rangeLabel(page: number, total: number): string {
  if (!total) {
    return '';
  }
  const first = (page - 1) * PER_PAGE + 1;
  const last = Math.min(page * PER_PAGE, total);
  return `${first}–${last} sur ${total} ${total > 1 ? 'réservations' : 'réservation'}`;
}
