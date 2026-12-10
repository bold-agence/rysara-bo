/**
 * Mesure des débordements horizontaux (même méthode que rysara-front) : chaque élément visible et
 * chaque texte est mesuré ; ce qui est dans un conteneur qui le coupe ou le fait défiler est laissé
 * de côté (html et body exceptés).
 */
import { Page } from '@playwright/test';

/** Éléments et textes qui dépassent l'écran à gauche ou à droite, décrits brièvement. */
export function overflowingElements(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const root = new Set<Element>([document.documentElement, document.body]);
    const clipped = (start: Element | null): boolean => {
      for (let node = start; node && !root.has(node); node = node.parentElement) {
        if (getComputedStyle(node).overflowX !== 'visible') {
          return true;
        }
      }
      return false;
    };
    const describe = (element: Element): string => {
      const id = element.id ? `#${element.id}` : '';
      const classes = Array.from(element.classList)
        .slice(0, 3)
        .map((name) => `.${name}`)
        .join('');
      return `${element.tagName.toLowerCase()}${id}${classes}`;
    };
    const found: string[] = [];
    const range = document.createRange();
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
    );
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const isText = node.nodeType === Node.TEXT_NODE;
      const element = isText ? node.parentElement : (node as Element);
      if (!element || (isText && !node.textContent?.trim())) {
        continue;
      }
      if (isText) {
        range.selectNodeContents(node);
      }
      const rect = isText ? range.getBoundingClientRect() : element.getBoundingClientRect();
      if (rect.width <= 1 || (rect.left >= -1 && rect.right <= width + 1)) {
        continue;
      }
      if (
        !element.checkVisibility({ visibilityProperty: true, opacityProperty: true }) ||
        clipped(isText ? element : element.parentElement)
      ) {
        continue;
      }
      const what = isText ? `texte « ${node.textContent!.trim().slice(0, 30)} » dans ` : '';
      found.push(
        `${what}${describe(element)} (${Math.round(rect.left)} → ${Math.round(rect.right)} px)`,
      );
    }
    // Barre de défilement horizontale de la page.
    if (document.documentElement.scrollWidth > width + 1) {
      found.push(`page plus large que l'écran (${document.documentElement.scrollWidth} px)`);
    }
    return [...new Set(found)];
  });
}

/** Attend les polices et deux images peintes (mise en page à jour). */
export async function settle(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>((done) =>
      requestAnimationFrame(() => requestAnimationFrame(() => done())),
    );
  });
}

/** 320 à 1920 px tous les 40 px, puis 2560 px. */
export const WIDTHS = [...Array.from({ length: 41 }, (_, index) => 320 + index * 40), 2560];

/** Téléphones et tablettes en paysage. */
export const LANDSCAPES = [
  { width: 568, height: 320 },
  { width: 667, height: 375 },
  { width: 844, height: 390 },
  { width: 932, height: 430 },
  { width: 1024, height: 768 },
];

/** Balayage des largeurs sur l'état affiché : problèmes trouvés. */
export async function sweep(page: Page, label: string): Promise<string[]> {
  const problems: string[] = [];
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    await settle(page);
    for (const element of await overflowingElements(page)) {
      problems.push(`${label}, ${width} px : ${element}`);
    }
  }
  return problems;
}
