import { inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';

/**
 * Jeton d'un lien reçu par e-mail (`?token=`), lu une fois puis retiré de l'adresse : il ne reste
 * ni dans l'historique, ni dans une capture d'écran de la barre d'adresse. À appeler dans le
 * constructeur d'une page.
 */
export function takeLinkToken(): string | null {
  const route = inject(ActivatedRoute);
  const router = inject(Router);
  const token = route.snapshot.queryParamMap.get('token');
  if (token !== null) {
    void router.navigate([], {
      relativeTo: route,
      queryParams: { token: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
  return token && /^[\w-]{1,100}$/.test(token) ? token : null;
}
