/**
 * Miroir, pour l'affichage, des règles de rysara-api (src/users/permission-rules.ts) : quelles
 * cases l'acteur peut cocher ou décocher. L'API reste la seule vraie protection ; le back-office
 * grise seulement ce qu'elle refuserait.
 *
 * - le superadmin donne et retire toutes les permissions ;
 * - les autres ne donnent ni ne retirent que les permissions qu'ils ont eux-mêmes ;
 * - « Gérer l'équipe » (users.manage) : le superadmin seul.
 */

/** Permission que seul le superadmin peut donner ou retirer (SUPERADMIN_ONLY_PERMISSION). */
export const SUPERADMIN_ONLY_PERMISSION = 'users.manage';

/** Personne qui coche les cases. */
export interface PermissionActor {
  readonly isSuperadmin: boolean;
  readonly permissions: readonly string[];
}

/** Pourquoi une case est grisée (null : l'acteur peut la changer). */
export type PermissionLock = 'superadmin-only' | 'not-owned' | null;

/** Raison affichée à côté d'une case grisée. */
export const LOCK_REASONS: Readonly<Record<Exclude<PermissionLock, null>, string>> = {
  'superadmin-only': 'Réservée au superadmin',
  'not-owned': "Vous n'avez pas cette permission",
};

/** Miroir de assertCanGrant et assertCanRevoke, pour une permission. */
export function permissionLock(actor: PermissionActor, code: string): PermissionLock {
  if (actor.isSuperadmin) {
    return null;
  }
  if (code === SUPERADMIN_ONLY_PERMISSION) {
    return 'superadmin-only';
  }
  return actor.permissions.includes(code) ? null : 'not-owned';
}

/**
 * Permissions à envoyer à l'API : celles que l'acteur ne peut pas toucher restent comme elles sont
 * (`current`), les autres suivent les cases cochées (`chosen`). Pour une invitation, `current` est
 * vide : seules les cases permises partent.
 */
export function permissionsToSend(
  actor: PermissionActor,
  current: readonly string[],
  chosen: ReadonlySet<string>,
): string[] {
  const kept = current.filter((code) => permissionLock(actor, code) !== null);
  const changed = [...chosen].filter((code) => permissionLock(actor, code) === null);
  return [...new Set([...kept, ...changed])];
}

/** Vrai si les deux listes ont les mêmes permissions, dans n'importe quel ordre. */
export function samePermissions(a: readonly string[], b: readonly string[]): boolean {
  const left = new Set(a);
  const right = new Set(b);
  return left.size === right.size && [...left].every((code) => right.has(code));
}
