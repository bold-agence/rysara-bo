/** Lignes par page des listes (Réservations, Messages, Utilisateurs, Services). */
export const LIST_PAGE_SIZE = 10;

/** Page d'un paramètre d'adresse (`?page=2`) : chiffres seulement, sinon 1. */
export function pageFromParam(raw: unknown): number {
  return typeof raw === 'string' && /^\d{1,6}$/.test(raw) ? Math.max(1, Number(raw)) : 1;
}

/**
 * Numéros proposés par une pagination : la première et la dernière page, la page courante et ses
 * voisines ; les autres sont remplacées par « … » (null).
 */
export function pageItems(current: number, pages: number): (number | null)[] {
  const shown = new Set([1, pages, current - 1, current, current + 1]);
  const items: (number | null)[] = [];
  for (let page = 1; page <= pages; page++) {
    if (shown.has(page)) {
      items.push(page);
    } else if (items.at(-1) !== null) {
      items.push(null);
    }
  }
  return items;
}

/** Nombre de pages d'une liste (au moins 1). */
export function pagesFor(total: number, perPage: number): number {
  return Math.max(1, Math.ceil(total / perPage));
}

/** « 26–50 sur 73 réservations » (vide sans élément). */
export function pageRangeLabel(
  page: number,
  total: number,
  perPage: number,
  unit: readonly [one: string, many: string],
): string {
  if (!total) {
    return '';
  }
  const first = (page - 1) * perPage + 1;
  const last = Math.min(page * perPage, total);
  return `${first}–${last} sur ${total} ${total > 1 ? unit[1] : unit[0]}`;
}
