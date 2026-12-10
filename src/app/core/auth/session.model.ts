import { PermissionCode } from './permissions';

/** Profil renvoyé par l'API (`UserProfile` de rysara-api). Jamais de mot de passe ni de jeton. */
export interface UserProfile {
  readonly id: number;
  readonly firstName: string;
  readonly lastName: string;
  readonly email: string;
  readonly phone: string | null;
  readonly status: 'INVITED' | 'ACTIVE' | 'DISABLED';
  readonly isSuperadmin: boolean;
  readonly permissions: readonly PermissionCode[];
  readonly lastLoginAt: string | null;
  readonly createdAt: string;
}

/** Jeton d'accès et sa durée de validité en secondes. */
export interface AccessToken {
  readonly accessToken: string;
  readonly expiresIn: number;
}

/** Réponse de la connexion et du rafraîchissement (le jeton de rafraîchissement part en cookie). */
export interface SessionResponse extends AccessToken {
  /** Fin absolue de la session (8 h, ou 7 jours avec « Rester connecté »), au format ISO. */
  readonly sessionExpiresAt: string;
  readonly user: UserProfile;
}

/** Invitation en attente (`GET /auth/invitation`). */
export interface InvitationSummary {
  readonly firstName: string;
  readonly lastName: string;
  readonly email: string;
}
