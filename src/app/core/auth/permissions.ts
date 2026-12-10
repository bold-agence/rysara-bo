/**
 * Codes des permissions, copiés de rysara-api (src/users/permissions.catalog.ts) : mêmes codes,
 * mêmes libellés, même ordre. `npm run test:scripts` vérifie qu'ils suivent ceux de l'API.
 *
 * Ils servent au typage des gardes, des menus et de `can()`, et aux libellés de « Mon compte »
 * (que voit aussi une personne sans `users.manage`, qui n'a pas accès au catalogue de l'API).
 * Les cases de l'écran Utilisateurs, elles, viennent seulement de l'API (`GET /admin/permissions`,
 * core/users/permission-catalog.service.ts).
 *
 * Le superadmin a toutes les permissions (l'API les renvoie toutes dans son profil). Le back-office
 * s'en sert seulement pour afficher ou masquer menus, boutons et pages : l'API reste la seule vraie
 * protection.
 */
export const PERMISSIONS = [
  { code: 'dashboard.view', label: 'Voir le tableau de bord' },
  { code: 'reservations.view', label: 'Voir les réservations' },
  { code: 'reservations.manage', label: 'Gérer les réservations' },
  { code: 'availability.view', label: 'Voir les disponibilités' },
  { code: 'availability.edit', label: 'Modifier les disponibilités' },
  { code: 'accommodations.content', label: "Modifier le contenu et l'ordre des hébergements" },
  {
    code: 'accommodations.pricing',
    label: 'Modifier les prix, le stock et les capacités des hébergements',
  },
  { code: 'accommodations.visibility', label: 'Mettre en ligne ou masquer les hébergements' },
  { code: 'extras.manage', label: 'Gérer les services' },
  { code: 'messages.read', label: 'Lire les messages' },
  { code: 'messages.reply', label: 'Répondre aux messages' },
  { code: 'users.manage', label: "Gérer l'équipe" },
  { code: 'settings.manage', label: "Gérer les paramètres de l'hôtel" },
] as const;

export type PermissionCode = (typeof PERMISSIONS)[number]['code'];

export const PERMISSION_CODES: readonly PermissionCode[] = PERMISSIONS.map(({ code }) => code);

/** Libellé français d'une permission. */
export function permissionLabel(code: PermissionCode): string {
  return PERMISSIONS.find((permission) => permission.code === code)?.label ?? code;
}

/** Vrai si la personne a au moins une des permissions demandées (aucune demandée : vrai). */
export function hasAnyPermission(
  owned: ReadonlySet<string>,
  required: readonly PermissionCode[] | undefined,
): boolean {
  return !required?.length || required.some((code) => owned.has(code));
}
