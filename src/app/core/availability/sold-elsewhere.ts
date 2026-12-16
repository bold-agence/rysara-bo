import { agree, oneUnit, unitCount, unitNoun } from '../accommodations/units';
import { ApiError } from '../http/api-error';
import { conflictNights } from '../reservations/reservation-labels';
import {
  GRID_MAX_NIGHTS,
  addDays,
  isIsoDate,
  nightCountLabel,
  nightsBetween,
} from './availability-dates';
import { AccommodationCategory, GridAccommodation, SoldElsewhereRow } from './availability.model';

/**
 * « Chambres prises par type » (comme le template) : pour chaque hébergement et SA période, le
 * nombre de chambres prises au total, réservations confirmées ici comprises. L'API en déduit,
 * nuit par nuit, les ventes ailleurs (SET_SOLD_ELSEWHERE).
 */

export interface TakenRow {
  readonly id: number;
  readonly name: string;
  /** Chambre ou studio : accord des libellés (« 1 studio pris »). */
  readonly category: AccommodationCategory;
  readonly stock: number;
  readonly from: string;
  readonly to: string;
  /** Dates changées pour cette ligne seulement. */
  readonly custom: boolean;
  /** Chambres prises demandées, et valeur de départ. */
  readonly taken: number;
  readonly original: number;
  /** Réservations confirmées ici (on ne descend pas dessous). */
  readonly minimum: number;
  /** Stock moins les indisponibles ; une nuit fermée ne monte pas au-delà de ce qui est pris. */
  readonly maximum: number;
}

/**
 * Ligne calculée sur les nuits de sa période (la nuit la plus chargée), avec les mêmes règles que
 * l'API (decideSoldElsewhere).
 */
export function takenRow(
  accommodation: GridAccommodation,
  from: string,
  to: string,
  custom = false,
): TakenRow {
  const stock = accommodation.stock;
  let taken = 0;
  let minimum = 0;
  let maximum = stock;
  for (const cell of accommodation.nights) {
    if (cell.night < from || cell.night >= to) {
      continue;
    }
    const used = cell.booked + cell.soldElsewhere;
    taken = Math.max(taken, used);
    minimum = Math.max(minimum, cell.booked);
    maximum = Math.min(maximum, cell.closed ? used : stock - cell.maintenance);
  }
  taken = Math.min(taken, stock);
  maximum = Math.max(maximum, minimum);
  return {
    id: accommodation.id,
    name: accommodation.nameFr,
    category: accommodation.category,
    stock,
    from,
    to,
    custom,
    taken,
    original: taken,
    minimum,
    maximum,
  };
}

export function isChanged(row: TakenRow): boolean {
  return row.taken !== row.original;
}

/** Nouvelles dates d'une ligne : le nombre demandé est gardé s'il reste possible. */
export function withDates(
  row: TakenRow,
  accommodation: GridAccommodation,
  from: string,
  to: string,
): TakenRow {
  const next = takenRow(accommodation, from, to, true);
  if (!isChanged(row)) {
    return next;
  }
  return { ...next, taken: Math.max(next.minimum, Math.min(next.maximum, row.taken)) };
}

/** Cases d'une ligne : prises (noir), indisponibles (hachurées), libres. */
export function squares(row: TakenRow): ('taken' | 'blocked' | 'free')[] {
  return Array.from({ length: row.stock }, (_, index) =>
    index < row.taken ? 'taken' : index >= row.maximum ? 'blocked' : 'free',
  );
}

/** « Complet », « Aucune prise · 3 libres », « 2 libres » */
export function rowState(row: TakenRow): string {
  const left = Math.max(0, row.maximum - row.taken);
  const free = `${left} ${left > 1 ? 'libres' : 'libre'}`;
  if (row.taken >= row.stock || left === 0) {
    return 'Complet';
  }
  return row.taken === 0 ? `Aucune prise · ${free}` : free;
}

/** « 2 réservées ici, déjà comptées » ; studio : « 1 réservé ici, déjà compté » */
export function rowNote(row: TakenRow): string | null {
  if (!row.minimum) {
    return null;
  }
  const counted = row.category === 'STUDIO' ? 'compté' : 'comptée';
  return `${row.minimum} ${agree('booked', row.category, row.minimum)} ici, déjà ${counted}${row.minimum > 1 ? 's' : ''}`;
}

/** Boutons −/+ : « Une chambre prise de plus : Chambre Jardin », « Un studio pris de moins : … ». */
export function stepLabel(row: Pick<TakenRow, 'name' | 'category'>, delta: 1 | -1): string {
  const unit = oneUnit(row.category, 'taken');
  return `${unit.charAt(0).toUpperCase()}${unit.slice(1)} de ${delta > 0 ? 'plus' : 'moins'} : ${row.name}`;
}

/** Erreur de dates avant l'envoi (lignes changées seulement), sinon null. */
export function datesError(rows: readonly TakenRow[], today: string): string | null {
  for (const row of rows.filter(isChanged)) {
    if (!isIsoDate(row.from) || !isIsoDate(row.to) || row.to <= row.from) {
      return `Vérifiez les dates de ${row.name}.`;
    }
    if (row.from < today) {
      return "Les dates ne peuvent pas commencer avant aujourd'hui.";
    }
    if (nightsBetween(row.from, row.to) > GRID_MAX_NIGHTS) {
      return `${GRID_MAX_NIGHTS} nuits au plus par période.`;
    }
  }
  return null;
}

/** Période de lecture couvrant toutes les lignes (92 nuits au plus), ou null si trop longue. */
export function coveringRange(
  ranges: readonly { from: string; to: string }[],
): { from: string; to: string } | null {
  const valid = ranges.filter(
    (range) => isIsoDate(range.from) && isIsoDate(range.to) && range.to > range.from,
  );
  if (!valid.length) {
    return null;
  }
  const from = valid.reduce((min, range) => (range.from < min ? range.from : min), valid[0]!.from);
  const to = valid.reduce((max, range) => (range.to > max ? range.to : max), valid[0]!.to);
  return nightsBetween(from, to) > GRID_MAX_NIGHTS ? null : { from, to };
}

export function requestRows(rows: readonly TakenRow[]): SoldElsewhereRow[] {
  return rows
    .filter(isChanged)
    .map(({ id, from, to, taken }) => ({ accommodationId: id, from, to, taken }));
}

/**
 * Message de confirmation : « Chambre Standard : 2 chambres prises, 3 nuits · Suite : complet,
 * 1 nuit » ; studio : « Studio Imran : complet, 2 nuits » ou « aucun studio pris ».
 */
export function savedMessage(rows: readonly TakenRow[]): string {
  const changed = rows.filter(isChanged);
  if (!changed.length) {
    return 'Aucun changement';
  }
  return changed
    .map((row) => {
      const state =
        row.taken >= row.stock
          ? 'complet'
          : row.taken
            ? unitCount(row.taken, row.category, 'taken')
            : `${row.category === 'STUDIO' ? 'aucun' : 'aucune'} ${unitNoun(row.category)} ${agree('taken', row.category)}`;
      return `${row.name} : ${state}, ${nightCountLabel(nightsBetween(row.from, row.to))}`;
    })
    .join(' · ');
}

/** Refus de l'API : message traduit, avec les hébergements et les nuits en cause. */
export function refusalText(error: ApiError, rows: readonly TakenRow[]): string {
  if (!error.conflicts.length) {
    return error.message;
  }
  const names = [
    ...new Set(
      error.conflicts
        .map((conflict) => rows.find((row) => row.id === conflict['accommodationId'])?.name)
        .filter((name): name is string => !!name),
    ),
  ];
  const nights = conflictNights(error.conflicts, new Date().getUTCFullYear());
  return `${error.message}${names.length ? ` ${names.join(', ')}` : ''}${nights ? ` : ${nights}.` : ''}`;
}

/** Période proposée à l'ouverture : la nuit demandée, ou aujourd'hui pour une nuit passée. */
export function openingRange(
  from: string,
  to: string,
  today: string,
): { from: string; to: string } {
  const start = from >= today ? from : today;
  return { from: start, to: to > start ? to : addDays(start, 1) };
}
