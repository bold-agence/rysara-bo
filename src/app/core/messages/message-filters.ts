import { Params } from '@angular/router';
import { FilterChip, searchChip } from '../format/filter-chip';
import { LIST_PAGE_SIZE } from '../format/page-items';
import { SUBJECTS, SUBJECT_LABELS } from './message-labels';
import { MessageQuery, MessageSubject } from './messages.model';

/**
 * Filtres de la liste, gardés dans l'adresse (`/messages?folder=archived&unread=1&q=diop&page=2`) :
 * le bouton Retour, un rechargement ou un lien partagé retrouvent la même vue. Une valeur
 * incorrecte dans l'adresse est ignorée, jamais envoyée à l'API.
 */
export interface MessageFilters {
  readonly archived: boolean;
  readonly unreadOnly: boolean;
  readonly subject: MessageSubject | null;
  readonly q: string;
  readonly page: number;
}

/** Messages par page (défaut de l'API). */
export const PER_PAGE = LIST_PAGE_SIZE;

/** Recherche : 100 caractères au plus (limite de l'API). */
export const SEARCH_MAX_LENGTH = 100;

export const EMPTY_FILTERS: MessageFilters = {
  archived: false,
  unreadOnly: false,
  subject: null,
  q: '',
  page: 1,
};

function text(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function page(value: unknown): number {
  const raw = text(value);
  if (!raw || !/^\d{1,6}$/.test(raw)) {
    return 1;
  }
  return Math.max(1, Number(raw));
}

/** Filtres lus dans l'adresse. */
export function filtersFromParams(params: Params): MessageFilters {
  return {
    archived: params['folder'] === 'archived',
    unreadOnly: params['unread'] === '1',
    subject: SUBJECTS.find((subject) => subject === params['subject']) ?? null,
    q: (text(params['q']) ?? '').trim().slice(0, SEARCH_MAX_LENGTH),
    page: page(params['page']),
  };
}

/** Paramètres de l'adresse (valeurs vides retirées, boîte de réception et page 1 implicites). */
export function filtersToParams(filters: MessageFilters): Params {
  const params: Params = {};
  if (filters.archived) params['folder'] = 'archived';
  if (filters.unreadOnly) params['unread'] = '1';
  if (filters.subject) params['subject'] = filters.subject;
  if (filters.q) params['q'] = filters.q;
  if (filters.page > 1) params['page'] = String(filters.page);
  return params;
}

/** Requête envoyée à l'API. */
export function filtersToQuery(filters: MessageFilters): MessageQuery {
  return {
    folder: filters.archived ? 'ARCHIVED' : 'INBOX',
    unread: filters.unreadOnly ? true : undefined,
    subject: filters.subject ?? undefined,
    q: filters.q || undefined,
    page: filters.page,
    perPage: PER_PAGE,
  };
}

/** Un filtre change : retour à la première page. */
export function withFilter(
  filters: MessageFilters,
  change: Partial<Omit<MessageFilters, 'page'>>,
): MessageFilters {
  return { ...filters, ...change, page: 1 };
}

/** Recherche, sujet ou non lus : la liste ne montre qu'une partie du dossier. */
export function hasFilters(filters: MessageFilters): boolean {
  return filters.unreadOnly || !!filters.subject || !!filters.q;
}

/** Filtres actifs : « 3 résultats » (les nombres des onglets comptent tout le dossier). */
export function resultsLabel(total: number): string {
  if (!total) {
    return 'Aucun résultat';
  }
  return `${total} ${total > 1 ? 'résultats' : 'résultat'}`;
}

/** Étiquettes des filtres actifs (hors dossier) : recherche, sujet, non lus seulement. */
export function filterChips(filters: MessageFilters): FilterChip[] {
  const chips = searchChip(filters.q);
  if (filters.subject) {
    chips.push({ key: 'subject', label: `Sujet : ${SUBJECT_LABELS[filters.subject]}` });
  }
  if (filters.unreadOnly) {
    chips.push({ key: 'unread', label: 'Non lus seulement' });
  }
  return chips;
}

/** Un filtre retiré par son étiquette (retour à la première page). */
export function withoutFilter(filters: MessageFilters, key: string): MessageFilters {
  const change: Partial<Omit<MessageFilters, 'page'>> =
    key === 'q'
      ? { q: '' }
      : key === 'subject'
        ? { subject: null }
        : key === 'unread'
          ? { unreadOnly: false }
          : {};
  return withFilter(filters, change);
}
