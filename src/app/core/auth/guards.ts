import { inject } from '@angular/core';
import {
  CanActivateFn,
  CanMatchFn,
  RedirectCommand,
  RedirectFunction,
  Router,
  UrlTree,
} from '@angular/router';
import { NavigationService } from '../navigation/navigation.service';
import { PermissionCode } from './permissions';
import { SessionService } from './session.service';

/** Données de route lues par `permissionGuard` : il faut l'une de ces permissions. */
export interface PermissionRouteData {
  readonly permissions?: readonly PermissionCode[];
  readonly superadminOnly?: boolean;
}

/** Écrans du back-office : seulement une fois connecté (sinon, les routes publiques prennent le relais). */
export const authenticatedOnly: CanMatchFn = () => inject(SessionService).isAuthenticated();

/** Connexion et mot de passe oublié : seulement sans session. */
export const anonymousOnly: CanMatchFn = () => !inject(SessionService).isAuthenticated();

/**
 * Permissions d'un écran (`data.permissions`, `data.superadminOnly`). Sans le droit : la page
 * « Accès refusé » s'affiche à la même adresse (skipLocationChange). L'API refuse de toute façon.
 */
export const permissionGuard: CanActivateFn = (route) => {
  const session = inject(SessionService);
  const { permissions, superadminOnly } = route.data as PermissionRouteData;
  const allowed =
    (!superadminOnly || session.isSuperadmin()) && session.can(...(permissions ?? []));
  if (allowed) {
    return true;
  }
  return new RedirectCommand(inject(Router).createUrlTree(['/forbidden']), {
    skipLocationChange: true,
  });
};

/** Accueil (`/`) : le premier écran permis, sinon « Mon compte ». */
export const redirectToHome: RedirectFunction = () => inject(NavigationService).home();

/** Adresse inconnue sans session : connexion, avec retour à l'adresse demandée. */
export const redirectToLogin: RedirectFunction = ({ url, queryParams, fragment }): UrlTree => {
  const router = inject(Router);
  const requested = router.serializeUrl(
    router.createUrlTree(['/', ...url.map((segment) => segment.path)], {
      queryParams,
      fragment: fragment ?? undefined,
    }),
  );
  return router.createUrlTree(['/login'], {
    queryParams: requested === '/' ? {} : { returnUrl: requested },
  });
};
