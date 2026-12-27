/**
 * Trait visible sous un onglet, pour comparer le back-office au modèle.
 *
 * Dans le modèle, le trait de l'onglet actif est sa bordure basse. Dans le back-office, une fois la
 * barre mesurée (`.tab-ink--ready`, TabInkDirective), cette bordure devient transparente et le
 * trait est le `::after` de la barre, placé sous l'onglet actif par trois variables CSS. Le trait
 * rendu est alors décrit comme une bordure (« 2px solid rgb(0, 0, 0) »), à condition qu'il soit
 * bien sous l'onglet (à 1 px près) ; sinon la description dit où il est.
 */
import { Locator } from '@playwright/test';

export function tabUnderline(tab: Locator): Promise<string> {
  return tab.evaluate((element) => {
    const own = getComputedStyle(element).getPropertyValue('border-bottom');
    const bar = element.closest('.tab-ink--ready');
    if (!(bar instanceof HTMLElement) || element.getAttribute('aria-selected') !== 'true') {
      return own;
    }
    const ink = getComputedStyle(bar, '::after');
    const read = (name: string): number => parseFloat(bar.style.getPropertyValue(name));
    const barBox = bar.getBoundingClientRect();
    const tabBox = element.getBoundingClientRect();
    const x = tabBox.left - barBox.left - bar.clientLeft + bar.scrollLeft;
    const y = tabBox.bottom - barBox.top - bar.clientTop + bar.scrollTop;
    const aligned =
      Math.abs(read('--tab-ink-x') - x) <= 1 &&
      Math.abs(read('--tab-ink-y') - y) <= 1 &&
      Math.abs(read('--tab-ink-w') - tabBox.width) <= 1;
    if (!aligned) {
      return `ink not under the tab (x ${read('--tab-ink-x')}/${Math.round(x)}, w ${read('--tab-ink-w')}/${Math.round(tabBox.width)})`;
    }
    return `${ink.height} solid ${ink.backgroundColor}`;
  });
}
