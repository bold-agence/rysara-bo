import { AnimationCallbackEvent } from '@angular/core';
import { prefersReducedMotion } from '../../core/ui/motion';

/** Durée du fondu de fermeture d'une fenêtre (confirm-dialog.component.css), en millisecondes. */
export const DIALOG_CLOSE_MS = 120;

/**
 * Fenêtre retirée par son parent (`@if`) : Angular garde l'élément le temps du fondu de fermeture
 * du `<dialog>` qu'il contient (`(animate.leave)` sur l'hôte), puis le retire. Rien à attendre si
 * le navigateur ferme sans fondu (pas de `overlay`) ou si le système demande de réduire les
 * animations. Au plus DIALOG_CLOSE_MS + 50 ms : rien ne reste bloqué.
 */
export function waitForDialogExit(event: AnimationCallbackEvent): void {
  const dialog = event.target.querySelector('dialog');
  if (!dialog || prefersReducedMotion() || !supportsOverlay()) {
    event.animationComplete();
    return;
  }
  let timer: ReturnType<typeof setTimeout> | null = null;
  const finish = (): void => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
      dialog.removeEventListener('transitionend', onEnd);
      event.animationComplete();
    }
  };
  const onEnd = (transition: TransitionEvent): void => {
    if (transition.target === dialog && transition.propertyName === 'opacity') {
      finish();
    }
  };
  timer = setTimeout(finish, DIALOG_CLOSE_MS + 50);
  dialog.addEventListener('transitionend', onEnd);
}

function supportsOverlay(): boolean {
  return (
    typeof CSS !== 'undefined' &&
    typeof CSS.supports === 'function' &&
    CSS.supports('overlay', 'auto')
  );
}
