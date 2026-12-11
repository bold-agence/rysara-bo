import { CatalogPermission } from './users.model';

/**
 * Titre de chaque module du catalogue. L'API ne renvoie que le code du module (« reservations ») :
 * seul son titre est traduit ici. Un module nouveau, absent de cette liste, s'affiche sous son code.
 */
export const MODULE_TITLES: Readonly<Record<string, string>> = {
  dashboard: 'Tableau de bord',
  reservations: 'Réservations',
  availability: 'Disponibilités',
  accommodations: 'Hébergements',
  extras: 'Services',
  messages: 'Messages',
  users: 'Équipe',
  settings: 'Paramètres',
};

/** Cases d'un module, dans l'ordre de l'API. */
export interface PermissionGroup {
  readonly module: string;
  readonly title: string;
  readonly permissions: readonly CatalogPermission[];
}

/** Titre d'un module (son code s'il est inconnu du back-office). */
export function moduleTitle(module: string): string {
  return (Object.hasOwn(MODULE_TITLES, module) ? MODULE_TITLES[module] : undefined) ?? module;
}

/** Regroupe le catalogue par module, dans l'ordre où l'API les donne. */
export function groupByModule(catalog: readonly CatalogPermission[]): PermissionGroup[] {
  const groups = new Map<string, CatalogPermission[]>();
  for (const permission of catalog) {
    const group = groups.get(permission.module);
    if (group) {
      group.push(permission);
    } else {
      groups.set(permission.module, [permission]);
    }
  }
  return [...groups].map(([module, permissions]) => ({
    module,
    title: moduleTitle(module),
    permissions,
  }));
}

/**
 * Groupes de la grille des cases, du plus petit au plus grand (1 case, puis 2, puis 3…), pour que
 * les lignes de la grille s'alignent ; l'ordre de l'API est gardé entre groupes de même taille.
 * Calculé sur le catalogue de l'API, sans liste écrite ici.
 */
export function bySize(groups: readonly PermissionGroup[]): PermissionGroup[] {
  // Array.prototype.sort est stable : à taille égale, l'ordre d'arrivée reste.
  return [...groups].sort((a, b) => a.permissions.length - b.permissions.length);
}

/** Catalogue chargé : la liste de l'API et ses groupes. */
export interface PermissionCatalog {
  readonly permissions: readonly CatalogPermission[];
  readonly groups: readonly PermissionGroup[];
}

export function toCatalog(permissions: readonly CatalogPermission[]): PermissionCatalog {
  return { permissions, groups: groupByModule(permissions) };
}

/** Case cochée ou décochée. */
export interface PermissionChange {
  readonly code: string;
  readonly checked: boolean;
}

/** Sélection après le changement d'une case. */
export function applyChange(
  selected: ReadonlySet<string>,
  { code, checked }: PermissionChange,
): ReadonlySet<string> {
  const next = new Set(selected);
  if (checked) {
    next.add(code);
  } else {
    next.delete(code);
  }
  return next;
}
