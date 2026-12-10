import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, from, switchMap, throwError } from 'rxjs';
import { ApiError, toApiError } from '../http/api-error';
import { PUBLIC_REQUEST } from './auth-api';
import { SessionService } from './session.service';

/** Réponses 401 qui méritent un rafraîchissement puis un seul nouvel essai. */
const RETRYABLE_401 = new Set(['TOKEN_EXPIRED', 'INVALID_TOKEN', 'AUTHENTICATION_REQUIRED']);

/** Réponses 403 qui peuvent venir de permissions changées depuis la connexion. */
const PERMISSION_403 = new Set(['PERMISSION_DENIED', 'SUPERADMIN_REQUIRED']);

/**
 * Joint le jeton d'accès aux requêtes vers l'API (sauf les requêtes publiques de AuthApi) :
 * - jeton proche de l'expiration : rafraîchi avant l'envoi ;
 * - réponse 401 (jeton expiré ou refusé) : un rafraîchissement, puis un seul nouvel essai ;
 *   si la session est refusée, retour à la connexion (SessionService.expire) ;
 * - réponse 403 de permission : le profil est rechargé (les menus et la page suivent).
 */
export const authInterceptor: HttpInterceptorFn = (request, next) => {
  if (request.context.get(PUBLIC_REQUEST)) {
    return next(request);
  }
  const session = inject(SessionService);
  const withToken = (token: string): HttpRequest<unknown> =>
    request.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
  const sessionEnded = () => {
    void session.expire();
    return throwError(() => new ApiError(401, 'SESSION_EXPIRED'));
  };

  return from(session.validAccessToken()).pipe(
    switchMap((token) => (token ? next(withToken(token)) : sessionEnded())),
    catchError((error: unknown) => {
      const apiError = toApiError(error);
      if (
        error instanceof HttpErrorResponse &&
        apiError.status === 401 &&
        RETRYABLE_401.has(apiError.code)
      ) {
        return from(session.refresh()).pipe(
          switchMap((ok) => {
            const token = ok ? session.freshAccessToken() : null;
            return token ? next(withToken(token)) : sessionEnded();
          }),
          catchError((retryError: unknown) => {
            const retried = toApiError(retryError);
            return retried.status === 401 && retried.code !== 'SESSION_EXPIRED'
              ? sessionEnded()
              : throwError(() => retryError);
          }),
        );
      }
      if (apiError.status === 403 && PERMISSION_403.has(apiError.code)) {
        void session.reloadProfile().catch(() => null);
      }
      return throwError(() => error);
    }),
  );
};
