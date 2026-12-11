/** Un filtre actif d'une liste : clé rendue à l'écran pour le retirer, libellé affiché. */
export interface FilterChip {
  readonly key: string;
  readonly label: string;
}

/** Libellé d'une recherche : « Recherche : « diop » ». */
export function searchChip(q: string): FilterChip[] {
  return q ? [{ key: 'q', label: `Recherche : « ${q} »` }] : [];
}

/** Nombre affiché sur le bouton « Filtres (n) » : les filtres du panneau (la recherche est à part). */
export function panelFilterCount(chips: readonly FilterChip[]): number {
  return chips.filter((chip) => chip.key !== 'q').length;
}
