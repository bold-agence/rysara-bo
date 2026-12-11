import { DOCUMENT, Injectable, inject } from '@angular/core';

/** Classes posées sur `<html>` pendant le blocage (styles.css). */
export const SCROLL_LOCK_CLASS = 'is-scroll-locked';
export const SCROLL_GUTTER_CLASS = 'is-scroll-locked--gutter';

/**
 * Fenêtres ouvertes : la page derrière ne défile plus du tout, comme dans le template
 * (ry-admin/admin.js, « l'écran derrière ne bouge plus »).
 *
 * - `<html>` passe en `overflow: hidden` ; si une barre de défilement était visible, sa place est
 *   gardée (`scrollbar-gutter: stable`) : la mise en page ne bouge pas d'un pixel.
 * - Molette et toucher (logique de admin.js, utile sur iPhone et tablette où `overflow` ne suffit
 *   pas toujours) : bloqués, sauf dans un bloc de la fenêtre qui peut encore défiler dans ce sens ;
 *   arrivé au bout, la fenêtre ne passe pas la main à la page. Zoom à deux doigts et Ctrl + molette
 *   restent permis.
 * - À la fermeture de la dernière fenêtre, la page revient exactement à sa position.
 *
 * Plusieurs fenêtres peuvent se superposer : le blocage dure jusqu'à la fermeture de la dernière.
 */
@Injectable({ providedIn: 'root' })
export class ScrollLockService {
  private readonly document = inject(DOCUMENT);
  private count = 0;
  private saved = { left: 0, top: 0 };
  private touch = { x: 0, y: 0 };

  get locked(): boolean {
    return this.count > 0;
  }

  lock(): void {
    if (this.count++ > 0) {
      return;
    }
    const view = this.document.defaultView;
    const root = this.document.documentElement;
    this.saved = { left: view?.scrollX ?? 0, top: view?.scrollY ?? 0 };
    // Barre classique (pas celle, superposée, des téléphones) : sa place reste réservée.
    const scrollbar = (view?.innerWidth ?? 0) - root.clientWidth;
    root.classList.toggle(SCROLL_GUTTER_CLASS, scrollbar > 0);
    root.classList.add(SCROLL_LOCK_CLASS);
    this.document.addEventListener('touchstart', this.rememberTouch, { passive: true });
    this.document.addEventListener('touchmove', this.stopBehind, { passive: false });
    this.document.addEventListener('wheel', this.stopBehind, { passive: false });
  }

  unlock(): void {
    if (this.count === 0 || --this.count > 0) {
      return;
    }
    this.document.removeEventListener('touchstart', this.rememberTouch);
    this.document.removeEventListener('touchmove', this.stopBehind);
    this.document.removeEventListener('wheel', this.stopBehind);
    const root = this.document.documentElement;
    root.classList.remove(SCROLL_LOCK_CLASS, SCROLL_GUTTER_CLASS);
    const view = this.document.defaultView;
    const { left, top } = this.saved;
    if (view && (view.scrollX !== left || view.scrollY !== top)) {
      view.scrollTo({ left, top, behavior: 'instant' });
    }
  }

  private readonly rememberTouch = (event: TouchEvent): void => {
    const point = event.touches[0];
    this.touch = { x: point?.clientX ?? 0, y: point?.clientY ?? 0 };
  };

  private readonly stopBehind = (event: Event): void => {
    const wheel = event.type === 'wheel' ? (event as WheelEvent) : null;
    const touches = wheel ? null : (event as TouchEvent).touches;
    // Zoom (Ctrl + molette, deux doigts) : toujours permis.
    if (wheel?.ctrlKey || (touches && touches.length > 1)) {
      return;
    }
    const point = touches?.[0];
    const dx = wheel ? wheel.deltaX : this.touch.x - (point?.clientX ?? this.touch.x);
    const dy = wheel ? wheel.deltaY : this.touch.y - (point?.clientY ?? this.touch.y);
    // Geste horizontal : la page ne défile pas en largeur (overflow-x: clip), bandes à onglets permises.
    if (Math.abs(dx) > Math.abs(dy)) {
      return;
    }
    const target = event.target instanceof Element ? event.target : null;
    if (!target?.closest('dialog[open]') || !canScroll(target, dy)) {
      event.preventDefault();
    }
  };
}

/** Un bloc de la fenêtre (elle comprise) peut encore défiler dans ce sens (`dy` < 0 : vers le haut). */
export function canScroll(element: Element, dy: number): boolean {
  for (let node: Element | null = element; node; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (/(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 1) {
      const room =
        dy < 0 ? node.scrollTop > 0 : node.scrollTop + node.clientHeight < node.scrollHeight - 1;
      if (room) {
        return true;
      }
    }
    if (node.tagName === 'DIALOG') {
      return false;
    }
  }
  return false;
}
