/**
 * Lecture du dessin d'une icône (champ `svg` de GET /api/icons) en formes sûres, comme sur le
 * site public (rysara-front, core/data/icon/icon-shapes.ts) : même règle, même rendu.
 *
 * Le texte de l'API n'est jamais injecté en HTML : seuls les éléments `<path d>` et
 * `<circle cx cy r>` sont reconnus, avec des valeurs contrôlées (commandes de tracé et nombres). Tout
 * autre élément ou attribut fait rejeter l'icône entière (elle n'est alors pas dessinée).
 */
export type IconShape =
  | { readonly kind: 'path'; readonly d: string }
  | { readonly kind: 'circle'; readonly cx: string; readonly cy: string; readonly r: string };

/** Commandes de tracé SVG, nombres, virgules et espaces : rien d'autre. */
const PATH_DATA = /^[MmLlHhVvCcSsQqTtAaZz0-9.,\s+-]+$/;
const NUMBER = /^-?(\d+\.?\d*|\.\d+)$/;
/** Un élément vide (`<path … />` ou `<path …></path>`) et ses attributs. */
const ELEMENT = /<(path|circle)((?:\s+[a-z]+="[^"<>]*")*)\s*(?:\/>|>\s*<\/\1>)/gy;
const ATTRIBUTE = /\s+([a-z]+)="([^"]*)"/g;

export function parseIconShapes(svg: string): IconShape[] | null {
  const shapes: IconShape[] = [];
  const source = svg.trim();
  ELEMENT.lastIndex = 0;
  let position = 0;
  while (position < source.length) {
    // Espaces entre les éléments.
    const spaces = /\s*/y;
    spaces.lastIndex = position;
    spaces.exec(source);
    position = spaces.lastIndex;
    if (position >= source.length) {
      break;
    }
    ELEMENT.lastIndex = position;
    const match = ELEMENT.exec(source);
    if (!match) {
      return null;
    }
    const shape = toShape(match[1] ?? '', readAttributes(match[2] ?? ''));
    if (!shape) {
      return null;
    }
    shapes.push(shape);
    position = ELEMENT.lastIndex;
  }
  return shapes.length ? shapes : null;
}

function readAttributes(text: string): Map<string, string> {
  const attributes = new Map<string, string>();
  for (const [, name = '', value = ''] of text.matchAll(ATTRIBUTE)) {
    attributes.set(name, value);
  }
  return attributes;
}

function toShape(tag: string, attributes: Map<string, string>): IconShape | null {
  if (tag === 'path') {
    const d = attributes.get('d');
    return attributes.size === 1 && d && PATH_DATA.test(d) ? { kind: 'path', d } : null;
  }
  const cx = attributes.get('cx') ?? '';
  const cy = attributes.get('cy') ?? '';
  const r = attributes.get('r') ?? '';
  const valid = attributes.size === 3 && [cx, cy, r].every((value) => NUMBER.test(value));
  return valid ? { kind: 'circle', cx, cy, r } : null;
}
