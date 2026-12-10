import { moduleTitle } from './permission-catalog';
import { SUPERADMIN_ONLY_PERMISSION } from './permission-rules';
import { CatalogPermission, UserStatus, UserSummary } from './users.model';

/** Statuts d'un compte, en français. */
export const STATUS_LABELS: Readonly<Record<UserStatus, string>> = {
  ACTIVE: 'Actif',
  INVITED: 'Invitation envoyée',
  DISABLED: 'Désactivé',
};

type Person = Pick<UserSummary, 'isSuperadmin' | 'permissions'>;

/** Rôle : superadmin, gestionnaire de l'équipe, ou simple utilisateur. */
export function roleLabel(user: Person): string {
  if (user.isSuperadmin) {
    return 'Superadmin';
  }
  return user.permissions.includes(SUPERADMIN_ONLY_PERMISSION) ? "Gère l'équipe" : 'Utilisateur';
}

/** « 1 permission », « 3 permissions ». */
export function permissionCount(count: number): string {
  return `${count} ${count > 1 ? 'permissions' : 'permission'}`;
}

/**
 * Résumé des accès pour la liste : les modules couverts, dans l'ordre du catalogue (« Réservations,
 * Messages +2 »). Sans catalogue (API injoignable), le nombre de permissions.
 */
export function accessSummary(
  user: Person,
  catalog: readonly CatalogPermission[] | null,
  shown = 2,
): string {
  if (user.isSuperadmin) {
    return 'Toutes les permissions';
  }
  if (!user.permissions.length) {
    return 'Aucune permission';
  }
  if (!catalog) {
    return permissionCount(user.permissions.length);
  }
  const owned = new Set<string>(user.permissions);
  const modules = [
    ...new Set(
      catalog.filter(({ code }) => owned.has(code)).map(({ module }) => moduleTitle(module)),
    ),
  ];
  if (!modules.length) {
    return permissionCount(user.permissions.length);
  }
  const rest = modules.length - shown;
  return modules.slice(0, shown).join(', ') + (rest > 0 ? ` +${rest}` : '');
}

/** Mois abrégés, comme Intl en français (sans charger Intl : coûteux au premier affichage). */
const MONTHS = [
  'janv.',
  'févr.',
  'mars',
  'avr.',
  'mai',
  'juin',
  'juil.',
  'août',
  'sept.',
  'oct.',
  'nov.',
  'déc.',
] as const;

/** Jour, mois, année, heures, minutes : à l'heure du navigateur, ou en UTC (`timeZone` 'UTC'). */
function parts(date: Date, timeZone?: 'UTC') {
  const utc = timeZone === 'UTC';
  return {
    day: utc ? date.getUTCDate() : date.getDate(),
    month: MONTHS[utc ? date.getUTCMonth() : date.getMonth()],
    year: utc ? date.getUTCFullYear() : date.getFullYear(),
    hours: utc ? date.getUTCHours() : date.getHours(),
    minutes: utc ? date.getUTCMinutes() : date.getMinutes(),
  };
}

const twoDigits = (value: number) => String(value).padStart(2, '0');

/** « 6 nov. », avec l'année si ce n'est pas celle de `now` (« 6 nov. 2025 »). */
export function shortDate(iso: string, now: Date = new Date(), timeZone?: 'UTC'): string {
  const { day, month, year } = parts(new Date(iso), timeZone);
  return year === parts(now, timeZone).year ? `${day} ${month}` : `${day} ${month} ${year}`;
}

/** « 6 nov. 2026 à 14:05 ». */
export function dateTime(iso: string, timeZone?: 'UTC'): string {
  const { day, month, year, hours, minutes } = parts(new Date(iso), timeZone);
  return `${day} ${month} ${year} à ${twoDigits(hours)}:${twoDigits(minutes)}`;
}

/** Précision sous le statut : dernière connexion, ou fin de l'invitation. */
export function statusDetail(
  user: Pick<UserSummary, 'status' | 'lastLoginAt' | 'invitationExpiresAt'>,
  now: Date = new Date(),
  timeZone?: 'UTC',
): string | null {
  if (user.status === 'INVITED') {
    if (!user.invitationExpiresAt) {
      return null;
    }
    return Date.parse(user.invitationExpiresAt) <= now.getTime()
      ? 'Invitation expirée'
      : `Expire le ${shortDate(user.invitationExpiresAt, now, timeZone)}`;
  }
  return user.lastLoginAt
    ? `Connexion le ${shortDate(user.lastLoginAt, now, timeZone)}`
    : 'Aucune connexion';
}

/** Initiale du carré noir, comme le template. */
export function initialOf(user: Pick<UserSummary, 'firstName' | 'lastName' | 'email'>): string {
  const source = user.firstName.trim() || user.lastName.trim() || user.email;
  return source.charAt(0).toUpperCase();
}

export function fullName(user: Pick<UserSummary, 'firstName' | 'lastName'>): string {
  return `${user.firstName} ${user.lastName}`.trim();
}
