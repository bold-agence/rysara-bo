import { AccommodationCategory } from './accommodations.model';

/**
 * Unités d'un hébergement selon sa catégorie : « chambre » (féminin) pour une chambre,
 * « studio » (masculin) pour un studio, avec l'accord des participes et adjectifs.
 * Catégorie inconnue (null) : « chambre », le cas le plus courant.
 */
export type UnitCategory = AccommodationCategory | null | undefined;

/** Mots accordés : [féminin singulier, féminin pluriel, masculin singulier, masculin pluriel]. */
const WORDS = {
  taken: ['prise', 'prises', 'pris', 'pris'],
  booked: ['réservée', 'réservées', 'réservé', 'réservés'],
  free: ['libre', 'libres', 'libre', 'libres'],
  blocked: ['bloquée', 'bloquées', 'bloqué', 'bloqués'],
  sold: ['vendue', 'vendues', 'vendu', 'vendus'],
  concerned: ['concernée', 'concernées', 'concerné', 'concernés'],
} as const;

export type UnitWord = keyof typeof WORDS;

const isStudio = (category: UnitCategory) => category === 'STUDIO';

/** « chambre », « chambres », « studio », « studios » (pluriel au-delà de 1). */
export function unitNoun(category: UnitCategory, count = 1): string {
  return `${isStudio(category) ? 'studio' : 'chambre'}${count > 1 ? 's' : ''}`;
}

/** « prise », « pris », « réservées »… accordé avec l'unité et le nombre. */
export function agree(word: UnitWord, category: UnitCategory, count = 1): string {
  const index = ((isStudio(category) ? 2 : 0) + (count > 1 ? 1 : 0)) as 0 | 1 | 2 | 3;
  return WORDS[word][index];
}

/** « 1 chambre », « 2 studios », « 1 studio pris », « 2 chambres prises ». */
export function unitCount(count: number, category: UnitCategory, word?: UnitWord): string {
  const noun = `${count} ${unitNoun(category, count)}`;
  return word ? `${noun} ${agree(word, category, count)}` : noun;
}

/** « une chambre », « un studio » (avec un mot accordé si donné : « une chambre prise »). */
export function oneUnit(category: UnitCategory, word?: UnitWord): string {
  const noun = isStudio(category) ? 'un studio' : 'une chambre';
  return word ? `${noun} ${agree(word, category)}` : noun;
}

/** « la chambre », « le studio ». */
export function theUnit(category: UnitCategory): string {
  return isStudio(category) ? 'le studio' : 'la chambre';
}

/** Libellé d'un champ de nombre : « Chambres », « Studios ». */
export function unitsLabel(category: UnitCategory): string {
  return isStudio(category) ? 'Studios' : 'Chambres';
}
