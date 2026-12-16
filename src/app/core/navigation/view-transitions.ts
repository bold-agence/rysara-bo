import {
  ActivatedRouteSnapshot,
  ViewTransitionInfo,
  ViewTransitionsFeatureOptions,
} from '@angular/router';
import { prefersReducedMotion } from '../ui/motion';

/** Route la plus profonde (l'écran affiché). */
function leaf(snapshot: ActivatedRouteSnapshot): ActivatedRouteSnapshot {
  let route = snapshot;
  while (route.firstChild) {
    route = route.firstChild;
  }
  return route;
}

/**
 * Fondu enchaîné seulement d'un écran à un autre (Réservations → Messages, liste → fiche). Pas
 * d'animation quand l'écran reste le même : onglet, recherche, filtre ou page de liste (paramètres
 * d'adresse), message suivant (même fiche) ; la saisie et les listes ne clignotent jamais. Rien
 * non plus si le système demande de réduire les animations.
 */
export function shouldAnimate({ from, to }: Pick<ViewTransitionInfo, 'from' | 'to'>): boolean {
  return !prefersReducedMotion() && leaf(from).routeConfig !== leaf(to).routeConfig;
}

/**
 * Transitions de vue du routeur (withViewTransitions) : la page affichée s'efface pendant que la
 * suivante apparaît (≈ 200 ms, styles.css), sans écran vide. Pas d'animation au premier
 * affichage. Pendant le fondu, la page reste cliquable (`::view-transition` laisse passer les
 * clics) : personne n'attend la fin d'une animation.
 */
export const VIEW_TRANSITIONS: ViewTransitionsFeatureOptions = {
  skipInitialTransition: true,
  onViewTransitionCreated: (info) => {
    if (!shouldAnimate(info)) {
      info.transition.skipTransition();
    }
  },
};
