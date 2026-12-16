import { LIST_PAGE_SIZE } from '../format/page-items';

/** Lignes d'un squelette de liste : une page pleine (10 lignes), comme la liste attendue. */
export const SKELETON_ROWS: readonly number[] = Array.from(
  { length: LIST_PAGE_SIZE },
  (_, index) => index,
);
