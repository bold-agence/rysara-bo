import { UserProfile } from '../auth/session.model';

/** Statut d'un compte (`UserStatus` de rysara-api). */
export type UserStatus = UserProfile['status'];

/**
 * Personne vue par un gestionnaire de l'équipe (`UserSummary` de rysara-api) : son profil, la date
 * d'expiration de son invitation en attente, et `canManage` (l'acteur peut-il agir sur elle ?).
 */
export interface UserSummary extends UserProfile {
  /** Fin de validité de l'invitation en attente (ISO), ou null. */
  readonly invitationExpiresAt: string | null;
  /** Faux sur soi-même, sur le superadmin, et sur une personne qui gère l'équipe (sauf pour le superadmin). */
  readonly canManage: boolean;
}

/**
 * Permission du catalogue de l'API (`GET /admin/permissions`) : seule source des cases, de leurs
 * libellés et de leurs modules. Le code reste une chaîne : un code nouveau, inconnu du
 * back-office, s'affiche quand même avec le libellé de l'API.
 */
export interface CatalogPermission {
  readonly code: string;
  readonly module: string;
  readonly label: string;
}

/** Invitation (`POST /admin/users/invitations`). */
export interface InvitationRequest {
  readonly firstName: string;
  readonly lastName: string;
  readonly email: string;
  readonly phone?: string;
  readonly permissions: readonly string[];
}

/** Résultat du transfert du rôle de superadmin. */
export interface SuperadminTransfer {
  readonly previousSuperadmin: UserProfile;
  readonly newSuperadmin: UserProfile;
}
