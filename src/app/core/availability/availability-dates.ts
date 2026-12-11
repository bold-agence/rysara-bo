import { LONG_MONTHS, LONG_WEEKDAYS, SHORT_MONTHS, SHORT_WEEKDAYS } from '../format/months';

/**
 * Dates des disponibilités : chaînes AAAA-MM-JJ calculées en UTC (Dakar est en UTC toute
 * l'année), et libellés français comme ceux du template, sans Intl (coûteux au premier affichage).
 */

/** Nuits affichées à la fois (comme le template, sur tous les écrans : choix validé). */
export const GRID_NIGHTS = 30;
/** Plus longue période d'une lecture de la grille (limite de l'API). */
export const GRID_MAX_NIGHTS = 92;

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function parts(iso: string): { year: number; month: number; day: number; weekday: number } {
  const [year = 0, month = 1, day = 1] = iso.split('-').map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return { year, month, day, weekday };
}

/** Date du calendrier valide (« 2026-02-30 » ne l'est pas). */
export function isIsoDate(text: string): boolean {
  if (!DATE.test(text)) {
    return false;
  }
  const { year, month, day } = parts(text);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function addDays(iso: string, days: number): string {
  const { year, month, day } = parts(iso);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

export function nightsBetween(from: string, to: string): number {
  const start = parts(from);
  const end = parts(to);
  return Math.round(
    (Date.UTC(end.year, end.month - 1, end.day) -
      Date.UTC(start.year, start.month - 1, start.day)) /
      86_400_000,
  );
}

/** Les `count` nuits à partir de `from`. */
export function nightsFrom(from: string, count: number): string[] {
  return Array.from({ length: count }, (_, index) => addDays(from, index));
}

/** « 12 déc. » */
export function shortDay(iso: string): string {
  const { month, day } = parts(iso);
  return `${day} ${SHORT_MONTHS[month - 1]}`;
}

/** « ven. 12 déc. 2026 » (titres des cases). */
export function mediumDay(iso: string): string {
  const { year, month, day, weekday } = parts(iso);
  return `${SHORT_WEEKDAYS[weekday]} ${day} ${SHORT_MONTHS[month - 1]} ${year}`;
}

/** « vendredi 12 décembre 2026 » (détail d'une nuit). */
export function longDay(iso: string): string {
  const { year, month, day, weekday } = parts(iso);
  return `${LONG_WEEKDAYS[weekday]} ${day} ${LONG_MONTHS[month - 1]} ${year}`;
}

/** En-tête d'une colonne : mois (première colonne et 1er du mois), jour de la semaine, jour. */
export function dayParts(
  iso: string,
  first: boolean,
): { month: string; weekday: string; day: string } {
  const { month, day, weekday } = parts(iso);
  return {
    month: first || day === 1 ? (SHORT_MONTHS[month - 1] ?? '').replace('.', '') : '',
    weekday: (SHORT_WEEKDAYS[weekday] ?? '').replace('.', ''),
    day: String(day),
  };
}

export function isWeekend(iso: string): boolean {
  const { weekday } = parts(iso);
  return weekday === 0 || weekday === 6;
}

/** Bandeau de la grille : « 11 déc. 2026 – 9 janv. 2027 » (première et dernière nuit). */
export function gridRangeLabel(from: string, nights = GRID_NIGHTS): string {
  const last = addDays(from, nights - 1);
  return `${shortDay(from)} ${from.slice(0, 4)} – ${shortDay(last)} ${last.slice(0, 4)}`;
}

/** Mois civil d'une date : première nuit, lendemain de la dernière, libellé (« décembre 2026 »). */
export function monthOf(iso: string): { from: string; to: string; label: string } {
  const { year, month } = parts(iso);
  const from = `${iso.slice(0, 7)}-01`;
  const to = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
  return { from, to, label: `${LONG_MONTHS[month - 1]} ${year}` };
}

/** « 3 nuits », « 1 nuit » */
export function nightCountLabel(nights: number): string {
  return `${nights} ${nights > 1 ? 'nuits' : 'nuit'}`;
}

/** Période d'un séjour ou d'un lot, comme le template : « 12 → 15 déc. », « 28 nov. → 2 déc. ». */
export function arrowRange(from: string, to: string): string {
  const start = from.slice(0, 7) === to.slice(0, 7) ? String(parts(from).day) : shortDay(from);
  return `${start} → ${shortDay(to)}`;
}

/** « du 12 déc. au 15 déc. · 3 nuits » (liste du mois). */
export function periodLabel(from: string, to: string): string {
  return `du ${shortDay(from)} au ${shortDay(to)} · ${nightCountLabel(nightsBetween(from, to))}`;
}
