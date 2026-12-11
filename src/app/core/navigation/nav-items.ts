import { PermissionCode, hasAnyPermission } from '../auth/permissions';

/** Compteur affiché dans une pastille du menu (`GET /admin/badges`). */
export type BadgeKey = 'pendingReservations' | 'unreadMessages';

/** Entrée du menu du back-office. */
export interface NavItem {
  /** Libellé affiché. */
  readonly label: string;
  /** Chemin de l'écran (route en anglais). */
  readonly path: string;
  /** Il faut au moins une de ces permissions pour voir l'entrée et ouvrir l'écran. */
  readonly permissions: readonly PermissionCode[];
  /** Pastille éventuelle : nombre à traiter. */
  readonly badge?: BadgeKey;
}

/**
 * Menu du back-office, dans l'ordre du template. Seuls les modules livrés y figurent : chaque
 * module ajoute son entrée en même temps que sa route (tableau de bord, réservations,
 * disponibilités, hébergements, services, messages, utilisateurs, paramètres).
 */
export const NAV_ITEMS: readonly NavItem[] = [
  // En tête : l'accueil de qui a dashboard.view (homePath prend la première entrée permise).
  { label: 'Tableau de bord', path: '/dashboard', permissions: ['dashboard.view'] },
  {
    label: 'Réservations',
    path: '/reservations',
    permissions: ['reservations.view', 'reservations.manage'],
    badge: 'pendingReservations',
  },
  {
    label: 'Disponibilités',
    path: '/availability',
    permissions: ['availability.view', 'availability.edit'],
  },
  {
    label: 'Hébergements',
    path: '/accommodations',
    permissions: ['accommodations.content', 'accommodations.pricing', 'accommodations.visibility'],
  },
  { label: 'Services', path: '/extras', permissions: ['extras.manage'] },
  {
    label: 'Messages',
    path: '/messages',
    permissions: ['messages.read', 'messages.reply'],
    badge: 'unreadMessages',
  },
  { label: 'Utilisateurs', path: '/users', permissions: ['users.manage'] },
  { label: 'Paramètres', path: '/settings', permissions: ['settings.manage'] },
];

/** Entrées que la personne peut voir. */
export function visibleNavItems(
  items: readonly NavItem[],
  owned: ReadonlySet<string>,
): readonly NavItem[] {
  return items.filter((item) => hasAnyPermission(owned, item.permissions));
}

/** Page d'accueil après connexion : le premier écran permis, sinon « Mon compte ». */
export function homePath(items: readonly NavItem[], owned: ReadonlySet<string>): string {
  return visibleNavItems(items, owned)[0]?.path ?? '/account';
}
