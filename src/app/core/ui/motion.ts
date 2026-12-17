/** Préférence « réduire les animations » du système : aucune animation, ni CSS ni script. */
export function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Durée des fondus d'apparition (contenu d'un onglet, fin de chargement), en millisecondes. */
export const FADE_IN_MS = 150;

/** Durée des fondus de disparition (réponse repliée), plus courts : on n'attend jamais. */
export const FADE_OUT_MS = 120;
