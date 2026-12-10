import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { UserProfile } from '../auth/session.model';
import { send } from '../http/send';
import {
  CatalogPermission,
  InvitationRequest,
  SuperadminTransfer,
  UserSummary,
} from './users.model';

/**
 * Appels de l'API pour l'équipe (`/admin/users`, `/admin/permissions`), tous soumis à la
 * permission `users.manage` (le transfert du rôle de superadmin : au superadmin seul).
 * Toutes les méthodes rejettent une ApiError.
 */
@Injectable({ providedIn: 'root' })
export class UsersApi {
  private readonly http = inject(HttpClient);

  /** Toute l'équipe : le superadmin d'abord, puis par nom et prénom. */
  list(): Promise<UserSummary[]> {
    return send(this.http.get<UserSummary[]>('/admin/users'));
  }

  get(id: number): Promise<UserSummary> {
    return send(this.http.get<UserSummary>(`/admin/users/${id}`));
  }

  /** Crée le compte (statut « invité ») et envoie l'e-mail ; si l'e-mail ne part pas, rien n'est créé. */
  invite(invitation: InvitationRequest): Promise<UserProfile> {
    return send(this.http.post<UserProfile>('/admin/users/invitations', invitation));
  }

  /** Nouveau lien d'invitation ; l'ancien ne marche plus. */
  async resendInvitation(id: number): Promise<void> {
    await send(this.http.post<unknown>(`/admin/users/${id}/resend-invitation`, null));
  }

  /** Permissions de la personne ; l'API ne regarde que ce qui change. */
  updatePermissions(id: number, permissions: readonly string[]): Promise<UserSummary> {
    return send(this.http.put<UserSummary>(`/admin/users/${id}/permissions`, { permissions }));
  }

  /** Désactive le compte : ses sessions sont fermées tout de suite. */
  disable(id: number): Promise<UserSummary> {
    return send(this.http.post<UserSummary>(`/admin/users/${id}/disable`, null));
  }

  enable(id: number): Promise<UserSummary> {
    return send(this.http.post<UserSummary>(`/admin/users/${id}/enable`, null));
  }

  /** Suppression définitive (une invitation en attente est annulée). */
  async remove(id: number): Promise<void> {
    await send(this.http.delete<void>(`/admin/users/${id}`));
  }

  /** Donne le rôle de superadmin à la personne ; l'acteur confirme avec son mot de passe. */
  transferSuperadmin(id: number, currentPassword: string): Promise<SuperadminTransfer> {
    return send(
      this.http.post<SuperadminTransfer>(`/admin/users/${id}/transfer-superadmin`, {
        currentPassword,
      }),
    );
  }

  /** Catalogue des permissions, dans l'ordre de l'API. */
  permissions(): Promise<CatalogPermission[]> {
    return send(this.http.get<CatalogPermission[]>('/admin/permissions'));
  }
}
