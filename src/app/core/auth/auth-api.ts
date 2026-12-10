import { HttpClient, HttpContext, HttpContextToken } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, firstValueFrom } from 'rxjs';
import { toApiError } from '../http/api-error';
import { AccessToken, InvitationSummary, SessionResponse, UserProfile } from './session.model';

/**
 * Requête sans jeton d'accès : connexion, rafraîchissement, déconnexion, mot de passe oublié,
 * invitation. L'intercepteur d'authentification la laisse passer telle quelle.
 */
export const PUBLIC_REQUEST = new HttpContextToken<boolean>(() => false);

const PUBLIC = (): HttpContext => new HttpContext().set(PUBLIC_REQUEST, true);

/**
 * Appels de l'API d'authentification (`/auth/*`). Les routes à cookie (login, refresh, logout,
 * logout-all) partent avec `withCredentials` : le navigateur envoie et reçoit le cookie httpOnly
 * du jeton de rafraîchissement, que ce code ne voit jamais.
 * Toutes les méthodes rejettent une ApiError.
 */
@Injectable({ providedIn: 'root' })
export class AuthApi {
  private readonly http = inject(HttpClient);

  login(email: string, password: string, rememberMe: boolean): Promise<SessionResponse> {
    return send(
      this.http.post<SessionResponse>(
        '/auth/login',
        { email, password, rememberMe },
        { withCredentials: true, context: PUBLIC() },
      ),
    );
  }

  refresh(): Promise<SessionResponse> {
    return send(
      this.http.post<SessionResponse>('/auth/refresh', null, {
        withCredentials: true,
        context: PUBLIC(),
      }),
    );
  }

  logout(): Promise<void> {
    return send(
      this.http.post<void>('/auth/logout', null, { withCredentials: true, context: PUBLIC() }),
    );
  }

  /** Ferme toutes les sessions de la personne (jeton d'accès exigé). */
  logoutAll(): Promise<void> {
    return send(this.http.post<void>('/auth/logout-all', null, { withCredentials: true }));
  }

  me(): Promise<UserProfile> {
    return send(this.http.get<UserProfile>('/auth/me'));
  }

  /** Renvoie un nouveau jeton d'accès ; les autres sessions de la personne sont fermées. */
  changePassword(currentPassword: string, newPassword: string): Promise<AccessToken> {
    return send(this.http.patch<AccessToken>('/auth/password', { currentPassword, newPassword }));
  }

  /** Réponse identique que l'adresse existe ou non (l'API ne dit pas qui a un compte). */
  forgotPassword(email: string): Promise<void> {
    return send(this.http.post<void>('/auth/forgot-password', { email }, { context: PUBLIC() }));
  }

  resetPassword(token: string, password: string): Promise<void> {
    return send(
      this.http.post<void>('/auth/reset-password', { token, password }, { context: PUBLIC() }),
    );
  }

  getInvitation(token: string): Promise<InvitationSummary> {
    return send(
      this.http.get<InvitationSummary>('/auth/invitation', {
        params: { token },
        context: PUBLIC(),
      }),
    );
  }

  acceptInvitation(token: string, password: string): Promise<void> {
    return send(
      this.http.post<void>('/auth/accept-invitation', { token, password }, { context: PUBLIC() }),
    );
  }
}

async function send<T>(request: Observable<T>): Promise<T> {
  try {
    return await firstValueFrom(request);
  } catch (error) {
    throw toApiError(error);
  }
}
