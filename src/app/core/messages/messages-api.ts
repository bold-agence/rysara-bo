import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { send } from '../http/send';
import {
  MessageDetail,
  MessageList,
  MessageQuery,
  ReplyPreview,
  ReplyRequest,
  ReplyResult,
} from './messages.model';

/**
 * Appels de l'API pour les messages du formulaire de contact (`/admin/messages`). Lire, marquer
 * non lu et archiver demandent messages.read ou messages.reply ; répondre et supprimer,
 * messages.reply. Toutes les méthodes rejettent une ApiError.
 */
@Injectable({ providedIn: 'root' })
export class MessagesApi {
  private readonly http = inject(HttpClient);

  /** Plus récents d'abord. */
  list(query: MessageQuery): Promise<MessageList> {
    let params = new HttpParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== '') {
        params = params.set(key, String(value));
      }
    }
    return send(this.http.get<MessageList>('/admin/messages', { params }));
  }

  /** Ouvrir un message le marque lu (côté API). */
  get(id: number): Promise<MessageDetail> {
    return send(this.http.get<MessageDetail>(path(id)));
  }

  replyPreview(id: number): Promise<ReplyPreview> {
    return send(this.http.get<ReplyPreview>(`${path(id)}/reply-preview`));
  }

  /** emailSent false : réponse gardée (échec d'envoi), message pas « Répondu ». */
  reply(id: number, body: ReplyRequest): Promise<ReplyResult> {
    return send(this.http.post<ReplyResult>(`${path(id)}/reply`, body));
  }

  markUnread(id: number): Promise<MessageDetail> {
    return send(this.http.post<MessageDetail>(`${path(id)}/unread`, {}));
  }

  archive(id: number): Promise<MessageDetail> {
    return send(this.http.post<MessageDetail>(`${path(id)}/archive`, {}));
  }

  unarchive(id: number): Promise<MessageDetail> {
    return send(this.http.post<MessageDetail>(`${path(id)}/unarchive`, {}));
  }

  /** Message archivé seulement (sinon 409 MESSAGE_NOT_ARCHIVED) ; ses réponses partent avec. */
  remove(id: number): Promise<void> {
    return send(this.http.delete<void>(path(id)));
  }
}

function path(id: number): string {
  return `/admin/messages/${id}`;
}
