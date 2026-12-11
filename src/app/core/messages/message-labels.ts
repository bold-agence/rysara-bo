import { SHORT_MONTHS } from '../format/months';
import { MessageAuthor, MessageLanguage, MessageSubject, ReplyEmailStatus } from './messages.model';

/** Libellés des sujets, comme le formulaire du site (et `subjectLabel` de l'API). */
export const SUBJECT_LABELS: Readonly<Record<MessageSubject, string>> = {
  STAY: 'Un séjour',
  EVENT: 'Un séminaire ou un événement',
  RESTAURANT: 'Le restaurant',
  OTHER: 'Autre',
};

export const SUBJECTS = Object.keys(SUBJECT_LABELS) as MessageSubject[];

/** En-tête de l'écran : « 3 non lus », « 1 non lu », « Tout est lu ». */
export function unreadLabel(unread: number): string {
  if (!unread) {
    return 'Tout est lu';
  }
  return `${unread} ${unread > 1 ? 'non lus' : 'non lu'}`;
}

const twoDigits = (value: number) => String(value).padStart(2, '0');

function sameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/**
 * Réception, comme le template, à l'heure de l'ordinateur : « aujourd'hui, 10 h 42 »,
 * « hier, 18 h 05 », sinon « le 6 nov. » (avec l'année si ce n'est pas l'année en cours).
 */
export function receivedLabel(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  const time = `${date.getHours()} h ${twoDigits(date.getMinutes())}`;
  if (sameDay(date, now)) {
    return `aujourd'hui, ${time}`;
  }
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (sameDay(date, yesterday)) {
    return `hier, ${time}`;
  }
  const day = `le ${date.getDate()} ${SHORT_MONTHS[date.getMonth()]}`;
  return date.getFullYear() === now.getFullYear() ? day : `${day} ${date.getFullYear()}`;
}

/** Date et heure complètes (historique des réponses) : « 6 nov. 2026 à 14 h 05 ». */
export function fullDateTime(iso: string): string {
  const date = new Date(iso);
  return `${date.getDate()} ${SHORT_MONTHS[date.getMonth()]} ${date.getFullYear()} à ${date.getHours()} h ${twoDigits(date.getMinutes())}`;
}

/** Auteur d'une réponse ; compte supprimé entre-temps. */
export function authorName(author: MessageAuthor): string {
  return author ? `${author.firstName} ${author.lastName}`.trim() : 'Compte supprimé';
}

/** État d'une réponse qui n'est pas partie normalement (null : envoyée). */
export function replyStatusLabel(status: ReplyEmailStatus): string | null {
  switch (status) {
    case 'FAILED':
      return "Échec d'envoi";
    case 'PENDING':
      return 'Envoi non confirmé';
    case 'SENT':
      return null;
  }
}

/** Lien `tel:` : chiffres et « + » seulement. */
export function phoneHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, '')}`;
}

export const LANGUAGE_NAMES: Readonly<Record<MessageLanguage, string>> = {
  fr: 'français',
  en: 'anglais',
};

/** Retour à la liste : « Tous les messages » ou « Messages archivés ». */
export function backLabel(archived: boolean): string {
  return archived ? 'Messages archivés' : 'Tous les messages';
}
