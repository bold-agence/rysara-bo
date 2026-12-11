import { IconShape, parseIconShapes } from './icon-shapes';
import { IconDefinition } from './accommodations.model';

/** Icône prête à dessiner (formes vérifiées) pour le choix des équipements. */
export interface IconOption {
  readonly code: string;
  readonly label: string;
  readonly shapes: readonly IconShape[];
}

/** Icônes du catalogue, sans celles dont le dessin n'est pas sûr (elles ne sont pas proposées). */
export function iconOptions(icons: readonly IconDefinition[]): IconOption[] {
  return icons.flatMap(({ code, label, svg }) => {
    const shapes = parseIconShapes(svg);
    return shapes ? [{ code, label, shapes }] : [];
  });
}
