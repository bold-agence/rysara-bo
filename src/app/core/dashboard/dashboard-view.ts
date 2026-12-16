import { photoUrl } from '../accommodations/accommodation-labels';
import { UnitCategory, agree, unitCount } from '../accommodations/units';
import { addDays, longDay, mediumDay } from '../availability/availability-dates';
import { GridAccommodation, NightCell } from '../availability/availability.model';
import { SHORT_MONTHS, SHORT_WEEKDAYS } from '../format/months';
import { receivedLabel as messageReceived } from '../messages/message-labels';
import {
  amountLabel,
  conflictNights,
  guestName,
  guestsLabel,
  nightsLabel,
  receivedLabel,
  stayRange,
} from '../reservations/reservation-labels';
import { ArrivalItem, Dashboard, ToProcessItem, UnreadMessageItem } from './dashboard.model';

/**
 * Textes du tableau de bord à partir des données de l'API (fonctions pures, sans Angular),
 * repris du template. Aucun montant n'est calculé : seuls ceux de l'API sont affichés. Un bloc
 * qui vaut null (permission absente) ne produit rien.
 */

/** Adresse d'un écran du back-office, avec ses paramètres. */
export interface DashboardLink {
  readonly path: string;
  readonly query?: Readonly<Record<string, string>>;
}

const plural = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`;

function dayOf(iso: string): { year: number; month: number; day: number; weekday: number } {
  const [year = 0, month = 1, day = 1] = iso.split('-').map(Number);
  return { year, month, day, weekday: new Date(Date.UTC(year, month - 1, day)).getUTCDay() };
}

/** En-tête : « Jeudi 11 décembre 2026 » (aujourd'hui à Dakar, donné par l'API). */
export function todayTitle(today: string): string {
  const text = longDay(today);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// ── Indicateurs

export interface Kpi {
  readonly key: 'pending' | 'arrivals' | 'upcoming' | 'unread';
  readonly label: string;
  readonly value: string;
  readonly note: string;
  readonly link: DashboardLink;
}

/** « les 12, 14 et 15 déc. », « le 12 déc. », « le 30 nov. et le 2 déc. » (jours d'arrivée). */
export function arrivalDaysNote(days: readonly string[]): string {
  const unique = [...new Set(days)].sort();
  if (!unique.length) {
    return 'aucune cette semaine';
  }
  const parts = unique.map((iso, index) => {
    const { month, day } = dayOf(iso);
    const next = unique[index + 1];
    const sameMonthAsNext = next !== undefined && dayOf(next).month === month;
    return sameMonthAsNext ? String(day) : `${day} ${SHORT_MONTHS[month - 1]}`;
  });
  const list =
    parts.length > 1 ? `${parts.slice(0, -1).join(', ')} et ${parts[parts.length - 1]}` : parts[0];
  return `${unique.length > 1 ? 'les' : 'le'} ${list}`;
}

/** Les 4 indicateurs du template ; un chiffre null (permission absente) n'est pas montré. */
export function kpis(dashboard: Dashboard): Kpi[] {
  const { counts } = dashboard;
  const items: Kpi[] = [];
  if (counts.pendingReservations !== null) {
    items.push({
      key: 'pending',
      label: 'À traiter',
      value: String(counts.pendingReservations),
      note: counts.pendingReservations ? 'demandes et réservations en attente' : 'tout est traité',
      link: { path: '/reservations', query: { status: 'PENDING' } },
    });
  }
  if (counts.arrivals !== null) {
    items.push({
      key: 'arrivals',
      label: 'Arrivées',
      value: String(counts.arrivals),
      note: dashboard.arrivals
        ? arrivalDaysNote(dashboard.arrivals.map(({ checkIn }) => checkIn))
        : 'cette semaine',
      link: { path: '/availability', query: { from: dashboard.week.from } },
    });
  }
  if (counts.upcomingStays !== null) {
    items.push({
      key: 'upcoming',
      label: 'Séjours à venir',
      value: String(counts.upcomingStays),
      note:
        counts.upcomingNights === null
          ? 'réservations confirmées'
          : `${nightsLabel(counts.upcomingNights)} au total`,
      link: { path: '/reservations', query: { status: 'CONFIRMED' } },
    });
  }
  if (counts.unreadMessages !== null) {
    items.push({
      key: 'unread',
      label: 'Messages non lus',
      value: String(counts.unreadMessages),
      note: 'formulaire de contact',
      link: { path: '/messages', query: { unread: '1' } },
    });
  }
  return items;
}

// ── À traiter

export interface ToProcessRow {
  readonly reference: string;
  readonly client: string;
  readonly details: string;
  readonly image: string | null;
  /** Montant de l'API, tel quel. */
  readonly amount: string;
  readonly received: string;
  /** « Plus assez de chambres… », ou null. */
  readonly alert: string | null;
  readonly link: DashboardLink;
  /** « Confirmer » : la fiche, fenêtre de confirmation ouverte (choix validé). */
  readonly confirmLink: DashboardLink;
}

export function toProcessRows(
  items: readonly ToProcessItem[],
  siteUrl: string,
  currentYear: number,
  /** Catégorie d'un hébergement (grille de la semaine) ; inconnue : « chambre ». */
  categoryOf: (accommodationId: number) => UnitCategory = () => null,
): ToProcessRow[] {
  return items.map((item) => {
    const received = receivedLabel(item, currentYear);
    return {
      reference: item.reference,
      client: guestName(item.guest),
      details: [
        item.accommodation.nameFr,
        stayRange(item.checkIn, item.checkOut, currentYear),
        guestsLabel(item),
      ].join(' · '),
      image: item.accommodation.coverPath ? photoUrl(siteUrl, item.accommodation.coverPath) : null,
      amount: amountLabel(item.amount, 'Montant à définir'),
      received: item.isManual ? `${item.sourceLabel} · ${received}` : received,
      alert: item.availability.sufficient
        ? null
        : `${categoryOf(item.accommodation.id) === 'STUDIO' ? 'Studio déjà pris' : 'Plus assez de chambres libres'} (nuits du ${conflictNights(
            item.availability.conflicts,
            currentYear,
          )})`,
      link: { path: `/reservations/${encodeURIComponent(item.reference)}` },
      confirmLink: {
        path: `/reservations/${encodeURIComponent(item.reference)}`,
        query: { action: 'confirm' },
      },
    };
  });
}

// ── Arrivées de la semaine

export interface ArrivalRow {
  readonly reference: string;
  readonly weekday: string;
  readonly day: string;
  readonly client: string;
  readonly details: string;
  readonly extra: string;
  readonly isToday: boolean;
  readonly isPast: boolean;
  readonly link: DashboardLink;
}

/** « 14:30 » → « 14 h 30 », comme les heures du template. */

/**
 * Arrivées de la semaine (choix validé) : celles du jour en tête, puis les suivantes, puis celles
 * déjà passées de la semaine. La ligne du bas reprend le template : canal (hors site), transfert
 * aéroport demandé, sinon heure d'arrivée prévue.
 */
export function arrivalRows(items: readonly ArrivalItem[], today: string): ArrivalRow[] {
  const rank = (checkIn: string) => (checkIn === today ? 0 : checkIn > today ? 1 : 2);
  return [...items]
    .sort(
      (a, b) =>
        rank(a.checkIn) - rank(b.checkIn) ||
        a.checkIn.localeCompare(b.checkIn) ||
        a.reference.localeCompare(b.reference),
    )
    .map((item) => {
      const { day, weekday } = dayOf(item.checkIn);
      // Heure d'arrivée : texte libre du client, affiché tel quel (jamais converti) ; vide : rien.
      const time = item.arrivalTime?.trim();
      const arrival = item.airportTransfer
        ? 'Transfert aéroport → hôtel demandé'
        : time
          ? `Arrivée prévue ${time}`
          : '';
      return {
        reference: item.reference,
        weekday: SHORT_WEEKDAYS[weekday]?.replace('.', '') ?? '',
        day: String(day),
        client: guestName(item.guest),
        details: `${item.accommodation.nameFr} · ${nightsLabel(item.nights)}`,
        extra: [item.source === 'WEBSITE' ? '' : `Via ${item.sourceLabel}`, arrival]
          .filter(Boolean)
          .join(' · '),
        isToday: item.checkIn === today,
        isPast: item.checkIn < today,
        link: { path: `/reservations/${encodeURIComponent(item.reference)}` },
      };
    });
}

// ── Messages

export interface MessageRow {
  readonly id: number;
  readonly name: string;
  readonly when: string;
  readonly subject: string;
  readonly excerpt: string;
  readonly link: DashboardLink;
}

export function messageRows(items: readonly UnreadMessageItem[], now: Date): MessageRow[] {
  return items.map((item) => ({
    id: item.id,
    name: item.fullName,
    when: messageReceived(item.receivedAt, now),
    subject: item.subjectLabel,
    excerpt: item.excerpt,
    link: { path: `/messages/${item.id}` },
  }));
}

// ── Cette semaine

/** « Cette semaine · 8 – 14 déc. », « Cette semaine · 29 déc. – 4 janv. » */
export function weekTitle(from: string, to: string): string {
  const first = dayOf(from);
  const last = dayOf(addDays(to, -1));
  const start =
    first.month === last.month
      ? String(first.day)
      : `${first.day} ${SHORT_MONTHS[first.month - 1]}`;
  return `Cette semaine · ${start} – ${last.day} ${SHORT_MONTHS[last.month - 1]}`;
}

export interface WeekDay {
  readonly night: string;
  /** « lun 8 » */
  readonly label: string;
  readonly isToday: boolean;
}

export function weekDays(nights: readonly string[], today: string): WeekDay[] {
  return nights.map((night) => {
    const { day, weekday } = dayOf(night);
    return {
      night,
      label: `${SHORT_WEEKDAYS[weekday]?.replace('.', '') ?? ''} ${day}`,
      isToday: night === today,
    };
  });
}

/** État d'une case, couleurs du template : réservé, en attente, indisponible, en partie, libre. */
export type WeekCellKind = 'site' | 'wait' | 'bloc' | 'part' | 'free';

export interface WeekCell {
  readonly night: string;
  readonly kind: WeekCellKind;
  /** Chambres encore libres d'un type à plusieurs chambres en partie pris, sinon vide. */
  readonly text: string;
  /** Bulle et nom accessible. */
  readonly title: string;
  readonly isPast: boolean;
  /** Lecture seule (choix validé) : un clic ouvre Disponibilités à cette nuit. */
  readonly link: DashboardLink;
}

/** Une case de la semaine, comme le template (`cellFor`), à partir de la case de l'API. */
export function weekCell(
  accommodation: Pick<GridAccommodation, 'nameFr' | 'stock' | 'category'>,
  cell: NightCell,
  today: string,
): WeekCell {
  const taken = cell.booked + cell.soldElsewhere;
  const used = taken + cell.maintenance;
  const isPast = cell.night < today;
  const at = `${accommodation.nameFr} · nuit du ${mediumDay(cell.night)}`;
  let kind: WeekCellKind;
  let state: string;
  if (accommodation.stock > 1) {
    kind =
      cell.freeRooms === 0
        ? taken
          ? 'site'
          : 'bloc'
        : used > 0
          ? 'part'
          : cell.pending
            ? 'wait'
            : 'free';
    const split = [
      taken ? `${taken} ${agree('booked', accommodation.category, taken)}` : '',
      cell.maintenance ? plural(cell.maintenance, 'indisponible', 'indisponibles') : '',
    ].filter(Boolean);
    state = cell.freeRooms
      ? `${unitCount(cell.freeRooms, accommodation.category, 'free')} sur ${accommodation.stock}`
      : cell.closed && !used
        ? 'fermé à la vente'
        : taken
          ? 'complet'
          : 'indisponible';
    if (split.length) {
      state += ` (${split.join(', ')})`;
    }
    if (cell.pending) {
      state += ` · ${cell.pending} en attente`;
    }
  } else if (taken) {
    kind = 'site';
    state = 'réservé';
  } else if (cell.maintenance) {
    kind = 'bloc';
    state = 'indisponible';
  } else if (cell.closed) {
    kind = 'bloc';
    state = 'fermé à la vente';
  } else if (cell.pending) {
    kind = 'wait';
    state = 'en attente';
  } else {
    kind = 'free';
    state = 'libre';
  }
  return {
    night: cell.night,
    kind,
    text: accommodation.stock > 1 && used > 0 && cell.freeRooms > 0 ? String(cell.freeRooms) : '',
    title: `${at} · ${state}${isPast ? ' · nuit passée' : ''}`,
    isPast,
    link: { path: '/availability', query: { from: cell.night } },
  };
}

export interface WeekRow {
  readonly id: number;
  readonly name: string;
  readonly cells: readonly WeekCell[];
}

export function weekRows(accommodations: readonly GridAccommodation[], today: string): WeekRow[] {
  return accommodations.map((accommodation) => ({
    id: accommodation.id,
    name: accommodation.nameFr,
    cells: accommodation.nights.map((cell) => weekCell(accommodation, cell, today)),
  }));
}
