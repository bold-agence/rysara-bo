import {
  UnitCategory,
  agree,
  oneUnit,
  theUnit,
  unitCount,
  unitNoun,
} from '../accommodations/units';
import {
  arrowRange,
  dayParts,
  isWeekend,
  longDay,
  mediumDay,
  periodLabel,
  shortDay,
} from './availability-dates';
import {
  AvailabilityGrid,
  BlockEntry,
  CellEntry,
  GridAccommodation,
  NightCell,
} from './availability.model';

/**
 * Ce qu'affichent la grille, le détail d'une nuit et la liste du mois, calculé depuis la réponse
 * de l'API (fonctions pures, sans Angular). Libellés et règles repris du template.
 */

/** Ce que la personne peut faire (permissions). */
export interface AvailabilityRights {
  /** availability.edit : actions de la grille, indisponibilités, chambres prises. */
  readonly edit: boolean;
  /** reservations.manage : « + Nouvelle réservation ». */
  readonly createReservation: boolean;
  /** reservations.view ou reservations.manage : l'API envoie les réservations des nuits. */
  readonly seeReservations: boolean;
}

/** Couleur d'un élément (petit carré), comme le template. */
export type Swatch = 'site' | 'wait' | 'bloc';

export interface DayHeader {
  readonly night: string;
  readonly month: string;
  readonly weekday: string;
  readonly day: string;
  readonly isToday: boolean;
  readonly isWeekend: boolean;
  readonly isPast: boolean;
}

export function dayHeaders(nights: readonly string[], today: string): DayHeader[] {
  return nights.map((night, index) => ({
    night,
    ...dayParts(night, index === 0),
    isToday: night === today,
    isWeekend: isWeekend(night),
    isPast: night < today,
  }));
}

/** Pastille de la ligne « Réservations » : réservées, en attente seulement, ou indisponibles. */
export type PillKind = 'booked' | 'wait' | 'block';

export interface GridCell {
  readonly night: string;
  readonly isPast: boolean;
  readonly closed: boolean;
  /** Début d'une suite de nuits au même statut : le texte n'y est écrit qu'une fois. */
  readonly statusStart: boolean;
  readonly statusText: string;
  readonly statusTitle: string;
  readonly canToggle: boolean;
  readonly free: number;
  readonly freeTitle: string;
  readonly canSell: boolean;
  readonly canUndo: boolean;
  readonly undoTitle: string;
  readonly pill: {
    readonly kind: PillKind;
    readonly text: string;
    /** Bulle, comme le template. */
    readonly title: string;
    /** Nom accessible : avec l'hébergement et la nuit. */
    readonly label: string;
  } | null;
  readonly price: string;
}

export interface GridRow {
  readonly id: number;
  readonly name: string;
  readonly sub: string;
  /** null : pas de prix par nuit (studios : forfaits non envoyés par la grille). */
  readonly priceLabel: string | null;
  readonly cells: readonly GridCell[];
}

/** « 4 chambres », « 1 chambre », « Appartement » (sous le nom, comme le template). */
export function stockLabel(accommodation: Pick<GridAccommodation, 'stock' | 'category'>): string {
  if (accommodation.stock > 1) {
    return `${accommodation.stock} chambres`;
  }
  return accommodation.category === 'ROOM' ? '1 chambre' : 'Appartement';
}

/** « 132 500 » (espaces fines insécables entre les milliers, comme les montants du template). */
export function rateText(amount: number): string {
  return String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

const plural = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`;

/** Chambres prises ici et ailleurs (le template les compte ensemble). */
function takenOf(cell: NightCell): number {
  return cell.booked + cell.soldElsewhere;
}

function pillOf(cell: NightCell, at: string, category: UnitCategory): GridCell['pill'] {
  const taken = takenOf(cell);
  const parts = [
    taken ? unitCount(taken, category, 'booked') : '',
    cell.pending ? `${cell.pending} en attente` : '',
    cell.maintenance ? plural(cell.maintenance, 'indisponible', 'indisponibles') : '',
  ].filter(Boolean);
  if (!parts.length) {
    return null;
  }
  const title = `${parts.join(' · ')} · voir le détail`;
  const label = `${at} · ${title}`;
  if (taken) {
    return { kind: 'booked', text: String(taken), title, label };
  }
  if (cell.pending) {
    return { kind: 'wait', text: String(cell.pending), title, label };
  }
  return { kind: 'block', text: String(cell.maintenance), title, label };
}

export function gridRows(
  grid: Pick<AvailabilityGrid, 'today' | 'accommodations'>,
  rights: Pick<AvailabilityRights, 'edit'>,
): GridRow[] {
  const today = grid.today;
  return grid.accommodations.map((accommodation) => {
    const name = accommodation.nameFr;
    const price = accommodation.nightlyRate === null ? '' : rateText(accommodation.nightlyRate);
    let previous: boolean | null = null;
    const cells = accommodation.nights.map((cell): GridCell => {
      const isPast = cell.night < today;
      const editable = rights.edit && !isPast;
      const statusStart = previous !== cell.closed;
      previous = cell.closed;
      const at = `${name} · nuit du ${mediumDay(cell.night)}`;
      const state = cell.closed ? 'fermé à la vente' : 'réservable';
      const hint = cell.closed ? 'cliquer pour rouvrir' : 'cliquer pour fermer';
      const canSell = editable && cell.freeRooms > 0;
      return {
        night: cell.night,
        isPast,
        closed: cell.closed,
        statusStart,
        statusText: statusStart ? (cell.closed ? 'Fermé' : 'Réservable') : '',
        statusTitle: `${at} · ${state}${editable ? ` : ${hint}` : ''}`,
        canToggle: editable,
        free: cell.freeRooms,
        freeTitle: `${at} · ${cell.freeRooms} à vendre sur ${accommodation.stock}${canSell ? ` · cliquer : ${unitCount(1, accommodation.category, 'sold')} ailleurs` : ''}`,
        canSell,
        canUndo: editable && cell.soldElsewhere > 0,
        undoTitle: `Remettre ${oneUnit(accommodation.category)} en vente · ${at}`,
        pill: pillOf(cell, at, accommodation.category),
        price,
      };
    });
    return {
      id: accommodation.id,
      name,
      sub: stockLabel(accommodation),
      priceLabel: accommodation.nightlyRate === null ? null : 'Prix · nuit',
      cells,
    };
  });
}

/** Remplace, dans la grille, les nuits recalculées par l'API après une modification. */
export function mergeRows(
  grid: AvailabilityGrid,
  rows: readonly GridAccommodation[],
): AvailabilityGrid {
  if (!rows.length) {
    return grid;
  }
  const updates = new Map<string, NightCell>();
  for (const row of rows) {
    for (const cell of row.nights) {
      updates.set(`${row.id}|${cell.night}`, cell);
    }
  }
  return {
    ...grid,
    accommodations: grid.accommodations.map((accommodation) =>
      rows.some((row) => row.id === accommodation.id)
        ? {
            ...accommodation,
            nights: accommodation.nights.map(
              (cell) => updates.get(`${accommodation.id}|${cell.night}`) ?? cell,
            ),
          }
        : accommodation,
    ),
  };
}

// ── Libellés des indisponibilités

export type LabelOf = (code: string | null) => string;

/** Provenance d'une vente ailleurs : libellé de l'API, ou le texte saisi pour « Autre ». */
export function channelLabel(
  entry: Pick<BlockEntry, 'source' | 'otherSource'>,
  labelOf: LabelOf,
): string {
  if (entry.source === 'OTHER' && entry.otherSource) {
    return entry.otherSource;
  }
  return labelOf(entry.source) || 'Ailleurs';
}

/** Une ligne du détail d'une nuit ou de la liste du mois. */
export interface EntryItem {
  /** Clé stable (référence, ou lot et hébergement). */
  readonly key: string;
  readonly swatch: Swatch;
  readonly label: string;
  readonly sub: string;
  readonly open: EntryAction | null;
}

/** Ce qu'ouvre une ligne. */
export type EntryAction =
  | { readonly kind: 'reservation'; readonly reference: string }
  | { readonly kind: 'soldElsewhere'; readonly from: string; readonly to: string }
  | { readonly kind: 'batch'; readonly batchId: string };

interface EntryContext {
  readonly accommodation: Pick<GridAccommodation, 'id' | 'stock' | 'category'>;
  readonly today: string;
  readonly rights: Pick<AvailabilityRights, 'edit'>;
  readonly sourceLabel: LabelOf;
  readonly reasonLabel: LabelOf;
}

function roomsSuffix(
  quantity: number | null,
  accommodation: Pick<GridAccommodation, 'stock' | 'category'>,
): string {
  return accommodation.stock > 1 && quantity
    ? ` · ${unitCount(quantity, accommodation.category)}`
    : '';
}

/** Action d'une indisponibilité : seulement avec availability.edit, et pas sur un lot terminé. */
function blockAction(entry: BlockEntry, context: EntryContext): EntryAction | null {
  if (!context.rights.edit || entry.to <= context.today) {
    return null;
  }
  if (entry.type === 'SOLD_ELSEWHERE') {
    const from = entry.from < context.today ? context.today : entry.from;
    return { kind: 'soldElsewhere', from, to: entry.to };
  }
  if (entry.type === 'MAINTENANCE') {
    return { kind: 'batch', batchId: entry.batchId };
  }
  // Fermeture : elle se lève depuis la ligne « Statut ».
  return null;
}

/** Ligne du détail d'une nuit (comme le template). */
export function nightItem(entry: CellEntry, context: EntryContext): EntryItem {
  if (entry.kind === 'RESERVATION') {
    const confirmed = entry.status === 'CONFIRMED';
    return {
      key: entry.reference,
      swatch: confirmed ? 'site' : 'wait',
      label: `${entry.guestName}${confirmed ? '' : ' · en attente'}`,
      sub: `${entry.reference}${roomsSuffix(entry.rooms, context.accommodation)} · ${arrowRange(entry.checkIn, entry.checkOut)}`,
      open: { kind: 'reservation', reference: entry.reference },
    };
  }
  const key = `${entry.batchId}|${context.accommodation.id}`;
  const range = arrowRange(entry.from, entry.to);
  const suffix = roomsSuffix(entry.quantity, context.accommodation);
  const open = blockAction(entry, context);
  switch (entry.type) {
    case 'SOLD_ELSEWHERE':
      return {
        key,
        swatch: 'site',
        label: `Réservé · ${channelLabel(entry, context.sourceLabel)}${suffix}`,
        sub: range,
        open,
      };
    case 'MAINTENANCE':
      return {
        key,
        swatch: 'bloc',
        label: `Indisponible · ${context.reasonLabel(entry.reason) || 'Travaux'}${suffix}`,
        sub: entry.note ? `${range} · ${entry.note}` : range,
        open,
      };
    case 'CLOSED':
      return { key, swatch: 'bloc', label: 'Fermé à la vente', sub: range, open };
  }
}

/** Détail d'une nuit d'un hébergement. */
export interface NightDetail {
  readonly accommodationId: number;
  readonly night: string;
  readonly kicker: string;
  readonly title: string;
  readonly isPast: boolean;
  /** Une case par chambre : réservée, indisponible ou libre. */
  readonly slots: readonly ('taken' | 'blocked' | 'free')[];
  readonly summary: string;
  readonly waitNote: string | null;
  readonly overbookedNote: string | null;
  readonly items: readonly EntryItem[];
  /** Texte sous la liste quand elle est vide. */
  readonly emptyText: string | null;
  readonly full: boolean;
  readonly canTune: boolean;
  readonly canBlock: boolean;
  readonly canCreate: boolean;
}

export function nightDetail(
  accommodation: GridAccommodation,
  cell: NightCell,
  grid: Pick<AvailabilityGrid, 'today' | 'sources' | 'reasons'>,
  rights: AvailabilityRights,
): NightDetail {
  const stock = accommodation.stock;
  const category = accommodation.category;
  const isPast = cell.night < grid.today;
  const taken = Math.min(takenOf(cell), stock);
  const blocked = cell.closed ? stock - taken : Math.min(cell.maintenance, stock - taken);
  const free = cell.freeRooms;
  const parts = [
    taken ? `${taken} ${agree('booked', category, taken)}` : '',
    blocked ? plural(blocked, 'indisponible', 'indisponibles') : '',
  ]
    .filter(Boolean)
    .join(', ');
  let summary: string;
  if (free) {
    summary = `${unitCount(free, category, 'free')} sur ${stock}${parts ? ` · ${parts}` : ''}`;
  } else if (!taken) {
    summary =
      stock > 1
        ? `Indisponible : les ${unitCount(stock, category)} sont ${agree('blocked', category, stock)}`
        : 'Indisponible';
  } else if (!blocked) {
    summary =
      stock > 1
        ? `Complet : les ${unitCount(stock, category)} sont ${agree('taken', category, stock)}`
        : 'Complet';
  } else {
    summary = `Complet : ${parts}`;
  }
  const context: EntryContext = {
    accommodation,
    today: grid.today,
    rights,
    sourceLabel: optionLabel(grid.sources),
    reasonLabel: optionLabel(grid.reasons),
  };
  const items = cell.entries.map((entry) => nightItem(entry, context));
  let emptyText: string | null = null;
  if (!items.length) {
    emptyText =
      !rights.seeReservations && cell.booked + cell.pending > 0
        ? "Les réservations ne s'affichent qu'avec une permission sur les réservations."
        : `Aucune réservation cette nuit : ${allFree(accommodation)}.`;
  }
  const full = free === 0 || isPast;
  return {
    accommodationId: accommodation.id,
    night: cell.night,
    kicker: `Nuit du ${longDay(cell.night)}${isPast ? ' · passée' : ''}`,
    title: accommodation.nameFr,
    isPast,
    slots: Array.from({ length: stock }, (_, index) =>
      index < taken ? 'taken' : index < taken + blocked ? 'blocked' : 'free',
    ),
    summary,
    waitNote: cell.pending
      ? `${cell.pending} ${cell.pending > 1 ? 'demandes en attente ne bloquent' : 'demande en attente ne bloque'} pas encore de ${unitNoun(category)}.`
      : null,
    overbookedNote: cell.overbooked
      ? `Plus de ${unitNoun(category, 2)} ${agree('taken', category, 2)} que le stock : vérifiez les réservations de cette nuit.`
      : null,
    items,
    emptyText,
    full,
    canTune: rights.edit && !isPast,
    canBlock: rights.edit,
    canCreate: rights.createReservation,
  };
}

/** « toutes les chambres sont libres », « la chambre est libre », « le studio est libre ». */
function allFree(accommodation: Pick<GridAccommodation, 'stock' | 'category'>): string {
  const { stock, category } = accommodation;
  if (stock > 1) {
    return `toutes les ${unitNoun(category, stock)} sont ${agree('free', category, stock)}`;
  }
  return `${theUnit(category)} est ${agree('free', category)}`;
}

/** Libellé d'une option de l'API (`sources`, `reasons`) ; code inconnu ou null : « ». */
export function optionLabel(options: readonly { code: string; label: string }[]): LabelOf {
  return (code) => (code ? (options.find((option) => option.code === code)?.label ?? code) : '');
}

// ── « Ce mois-ci » et « Tout le mois »

export interface MonthItem extends EntryItem {
  readonly from: string;
  readonly source: string;
  readonly who: string;
  readonly accommodation: string;
  readonly period: string;
}

/**
 * Réservations et indisponibilités qui touchent le mois, une ligne par réservation et par lot
 * d'un hébergement, triées par première nuit (comme le template). Calculé depuis la grille du
 * mois : une réservation n'y figure qu'avec une permission sur les réservations.
 */
export function monthItems(
  grid: AvailabilityGrid,
  rights: Pick<AvailabilityRights, 'edit'>,
): MonthItem[] {
  const sourceLabel = optionLabel(grid.sources);
  const reasonLabel = optionLabel(grid.reasons);
  const items = new Map<string, MonthItem>();
  for (const accommodation of grid.accommodations) {
    const context: EntryContext = {
      accommodation,
      today: grid.today,
      rights,
      sourceLabel,
      reasonLabel,
    };
    for (const cell of accommodation.nights) {
      for (const entry of cell.entries) {
        const base = nightItem(entry, context);
        if (items.has(base.key)) {
          continue;
        }
        items.set(base.key, monthItem(entry, base, accommodation, context));
      }
    }
  }
  // Tri stable : à première nuit égale, l'ordre de la grille (ordre d'affichage des hébergements).
  return [...items.values()].sort((a, b) => (a.from === b.from ? 0 : a.from < b.from ? -1 : 1));
}

function monthItem(
  entry: CellEntry,
  base: EntryItem,
  accommodation: GridAccommodation,
  context: EntryContext,
): MonthItem {
  const shared = { ...base, accommodation: accommodation.nameFr };
  if (entry.kind === 'RESERVATION') {
    return {
      ...shared,
      from: entry.checkIn,
      source: entry.status === 'CONFIRMED' ? 'Réservation' : 'En attente',
      who: `${entry.guestName}${entry.status === 'CONFIRMED' ? '' : ' · en attente'}`,
      period: periodLabel(entry.checkIn, entry.checkOut),
    };
  }
  const period = periodLabel(entry.from, entry.to);
  switch (entry.type) {
    case 'SOLD_ELSEWHERE': {
      const quantity = entry.quantity ?? 1;
      return {
        ...shared,
        from: entry.from,
        source: channelLabel(entry, context.sourceLabel),
        who: unitCount(quantity, accommodation.category, 'taken'),
        period,
      };
    }
    case 'MAINTENANCE':
      return {
        ...shared,
        from: entry.from,
        source: 'Indisponible',
        who: context.reasonLabel(entry.reason) || 'Travaux',
        period,
      };
    case 'CLOSED':
      return {
        ...shared,
        from: entry.from,
        source: 'Indisponible',
        who: 'Fermé à la vente',
        period,
      };
  }
}

/** « 12 éléments », « 1 élément » */
export function itemCountLabel(count: number): string {
  return plural(count, 'élément', 'éléments');
}

// ── Messages après une action en un clic (comme le template)

export function soldMessage(name: string, night: string, free: number): string {
  return `${name} · ${shortDay(night)} : ${free} à vendre`;
}

export function statusMessage(name: string, night: string, closed: boolean): string {
  return `${name} · ${shortDay(night)} : ${closed ? 'fermé à la vente' : 'réservable'}`;
}
