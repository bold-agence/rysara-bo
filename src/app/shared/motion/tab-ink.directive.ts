import { DestroyRef, Directive, ElementRef, afterNextRender, inject } from '@angular/core';

/**
 * Trait de l'onglet actif qui glisse vers le nouvel onglet (barre d'onglets `role="tablist"` aux
 * boutons `.tab`). Le trait est le `::after` de la barre (styles.css, `.tab-ink`), placé par
 * deux variables CSS (position et largeur) : seul `transform` change, l'animation reste sur la
 * carte graphique, fluide même sur un processeur lent.
 *
 * - Avant la première mesure, le trait natif de l'onglet (`.tab.is-on`) reste affiché : jamais
 *   d'onglet sans trait.
 * - Le trait glisse quand l'onglet actif change (`aria-selected`) ; il se replace sans animation
 *   quand la largeur des onglets change (nombres chargés, police, fenêtre).
 * - Préférence « réduire les animations » : aucun glissement (styles.css).
 */
@Directive({
  selector: '[ryTabInk]',
  host: { class: 'tab-ink' },
})
export class TabInkDirective {
  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      let selected: Element | null = null;

      const place = (slide: boolean): void => {
        const tab = host.querySelector('[role="tab"][aria-selected="true"]');
        if (!tab) {
          host.classList.remove('tab-ink--ready');
          selected = null;
          return;
        }
        const hostBox = host.getBoundingClientRect();
        const tabBox = tab.getBoundingClientRect();
        // Repère du `::after` : bord intérieur de la barre, défilement compris (onglets qui
        // défilent sur un petit écran).
        const x = tabBox.left - hostBox.left - host.clientLeft + host.scrollLeft;
        const y = tabBox.bottom - hostBox.top - host.clientTop + host.scrollTop;
        host.classList.toggle('tab-ink--slide', slide && selected !== null && selected !== tab);
        host.style.setProperty('--tab-ink-x', `${x}px`);
        host.style.setProperty('--tab-ink-y', `${y}px`);
        host.style.setProperty('--tab-ink-w', `${tabBox.width}`);
        host.classList.add('tab-ink--ready');
        selected = tab;
      };

      const resizes =
        typeof ResizeObserver === 'function' ? new ResizeObserver(() => place(false)) : null;
      const watchTabs = (): void => {
        host.querySelectorAll('[role="tab"]').forEach((tab) => resizes?.observe(tab));
      };

      // Onglet actif changé (ou onglets ajoutés) : le trait glisse.
      const mutations = new MutationObserver(() => {
        watchTabs();
        place(true);
      });
      mutations.observe(host, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['aria-selected'],
      });
      resizes?.observe(host);
      watchTabs();
      place(false);

      destroyRef.onDestroy(() => {
        mutations.disconnect();
        resizes?.disconnect();
      });
    });
  }
}
