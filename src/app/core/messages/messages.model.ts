/**
 * Types des réponses de l'API pour les messages du formulaire de contact (`/admin/messages`).
 * Libellés en français fournis par l'API (subjectLabel) ; dates en ISO 8601 (UTC).
 */

/** Les 4 sujets du formulaire du site. */
export type MessageSubject = 'STAY' | 'EVENT' | 'RESTAURANT' | 'OTHER';

/** Langue du message : celle de la réponse préremplie. */
export type MessageLanguage = 'fr' | 'en';

/** Dossier de la liste. */
export type MessageFolder = 'INBOX' | 'ARCHIVED';

/** État de l'e-mail d'une réponse (PENDING : résultat jamais noté). */
export type ReplyEmailStatus = 'PENDING' | 'SENT' | 'FAILED';

/** Auteur d'une réponse ; null si son compte a été supprimé. */
export type MessageAuthor = {
  readonly id: number;
  readonly firstName: string;
  readonly lastName: string;
} | null;

interface MessageBase {
  readonly id: number;
  readonly fullName: string;
  readonly email: string;
  readonly phone: string | null;
  readonly subject: MessageSubject;
  readonly subjectLabel: string;
  readonly language: MessageLanguage;
  readonly isRead: boolean;
  readonly isArchived: boolean;
  readonly receivedAt: string;
  /** Dernière réponse partie (null : jamais répondu, ou seulement des échecs). */
  readonly repliedAt: string | null;
}

export interface MessageListItem extends MessageBase {
  /** 90 caractères au plus, sur une ligne. */
  readonly excerpt: string;
  /** Réponses enregistrées, échecs compris. */
  readonly replyCount: number;
}

export interface MessageList {
  readonly page: number;
  readonly perPage: number;
  /** Total de la liste filtrée. */
  readonly total: number;
  /** Toute la boîte, sans les filtres (onglets, « N non lus »). */
  readonly counts: { readonly inbox: number; readonly archived: number; readonly unread: number };
  readonly items: readonly MessageListItem[];
}

export interface MessageReply {
  readonly id: number;
  readonly recipient: string;
  readonly subject: string;
  readonly body: string;
  readonly emailStatus: ReplyEmailStatus;
  readonly sentAt: string;
  readonly sentBy: MessageAuthor;
}

export interface MessageDetail extends MessageBase {
  readonly body: string;
  readonly repliedBy: MessageAuthor;
  /** Plus anciennes d'abord. */
  readonly replies: readonly MessageReply[];
}

/** Réponse envoyée : la fiche à jour, et si l'e-mail est parti. */
export interface ReplyResult extends MessageDetail {
  readonly emailSent: boolean;
}

/** Réponse préremplie (modèle de l'API, dans la langue du message). */
export interface ReplyPreview {
  readonly to: string;
  readonly language: MessageLanguage;
  readonly subject: string;
  readonly body: string;
}

export interface ReplyRequest {
  readonly subject: string;
  readonly body: string;
}

/** Paramètres de `GET /admin/messages`. */
export interface MessageQuery {
  readonly folder?: MessageFolder;
  readonly unread?: boolean;
  readonly subject?: MessageSubject;
  readonly q?: string;
  readonly page?: number;
  readonly perPage?: number;
}
