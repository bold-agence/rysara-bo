import {
  AnimationCallbackEvent,
  Directive,
  ElementRef,
  afterRenderEffect,
  inject,
  input,
} from '@angular/core';
import { FADE_IN_MS, FADE_OUT_MS, prefersReducedMotion } from '../../core/ui/motion';

const UNSET = Symbol('unset');

/**
 * Le contenu apparaît en fondu court (opacité seule, sur la carte graphique) : à sa création
 * (fin d'un chargement, onglet affiché) et chaque fois que la clé `ryFadeIn` change (onglet de la
 * liste affichée). Sans clé : seulement à la création. Les lignes d'une liste suivies par rang
 * gardent leur place (CLS) : c'est le bloc entier qui apparaît. Rien si le système demande de
 * réduire les animations.
 */
@Directive({ selector: '[ryFadeIn]' })
export class FadeInDirective {
  /** Clé du contenu affiché (onglet, dossier) ; vide : fondu à la création seulement. */
  readonly ryFadeIn = input<unknown>(undefined);

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    let shown: unknown = UNSET;
    afterRenderEffect({
      write: () => {
        const key = this.ryFadeIn();
        if (shown === UNSET || !Object.is(shown, key)) {
          fadeIn(element);
        }
        shown = key;
      },
    });
  }
}

/** Fondu d'apparition par l'API Web Animations (rien sans elle, ni avec « réduire les animations »). */
export function fadeIn(element: HTMLElement): void {
  if (typeof element.animate !== 'function' || prefersReducedMotion()) {
    return;
  }
  element.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE_IN_MS, easing: 'ease-out' });
}

/**
 * Fondu de disparition d'un bloc retiré par Angular (`(animate.leave)="fadeOut($event)"`) : le
 * bloc reste le temps du fondu, puis il est retiré. Immédiat sans l'API Web Animations ou avec
 * « réduire les animations ».
 */
export function fadeOut(event: AnimationCallbackEvent): void {
  const element = event.target as HTMLElement;
  if (typeof element.animate !== 'function' || prefersReducedMotion()) {
    event.animationComplete();
    return;
  }
  const animation = element.animate([{ opacity: 1 }, { opacity: 0 }], {
    duration: FADE_OUT_MS,
    easing: 'ease-in',
  });
  let done = false;
  const complete = () => {
    if (!done) {
      done = true;
      event.animationComplete();
    }
  };
  animation.onfinish = complete;
  animation.oncancel = complete;
}
