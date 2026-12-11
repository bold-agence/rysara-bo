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
