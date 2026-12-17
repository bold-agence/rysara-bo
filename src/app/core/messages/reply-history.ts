import { authorName, fullDateTime, replyStatusLabel } from './message-labels';
import { MessageReply } from './messages.model';

/** Longueur du début de texte d'une réponse repliée (avant « … »). */
export const REPLY_EXCERPT_LENGTH = 80;

/** Une réponse de l'historique, telle que l'affiche la fiche d'un message. */
export interface ReplyItem {
  readonly id: number;
  /** « Réponse de Awa Ndiaye · 6 nov. 2026 à 14 h 05 ». */
  readonly heading: string;
  /** Ligne repliée, après l'en-tête : le début du texte (« Bonjour Aminata, la salle… »). */
  readonly excerpt: string;
  /** « Échec d'envoi », « Envoi non confirmé », ou null (envoyée). */
  readonly status: string | null;
  readonly subject: string;
  readonly body: string;
  /**
   * Peut se replier : à partir de 2 réponses, toutes sauf la dernière, et jamais une réponse en
   * échec d'envoi (elle reste toujours visible).
   */
  readonly collapsible: boolean;
}

/** Début d'un texte sur une ligne : espaces et retours fusionnés, coupé à un mot, « … ». */
export function excerpt(text: string, max = REPLY_EXCERPT_LENGTH): string {
  const line = text.replace(/\s+/g, ' ').trim();
  if (line.length <= max) {
    return line;
  }
  const cut = line.slice(0, max);
  const space = cut.lastIndexOf(' ');
  return `${(space > max / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** Historique des réponses (plus anciennes d'abord, comme l'API). */
export function replyItems(replies: readonly MessageReply[]): ReplyItem[] {
  const last = replies.length - 1;
  return replies.map((reply, index) => {
    const heading = `Réponse de ${authorName(reply.sentBy)} · ${fullDateTime(reply.sentAt)}`;
    return {
      id: reply.id,
      heading,
      excerpt: excerpt(reply.body),
      status: replyStatusLabel(reply.emailStatus),
      subject: reply.subject,
      body: reply.body,
      collapsible: replies.length >= 2 && index < last && reply.emailStatus !== 'FAILED',
    };
  });
}
