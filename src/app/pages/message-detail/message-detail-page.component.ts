import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { SessionService } from '../../core/auth/session.service';
import { ApiError, toApiError } from '../../core/http/api-error';
import {
  LANGUAGE_NAMES,
  backLabel,
  phoneHref,
  receivedLabel,
  unreadLabel,
} from '../../core/messages/message-labels';
import { MessageListStateService } from '../../core/messages/message-list-state.service';
import { MessagesApi } from '../../core/messages/messages-api';
import { MessageDetail, ReplyPreview } from '../../core/messages/messages.model';
import { ReplyItem, replyItems } from '../../core/messages/reply-history';
import {
  MAX_REPLY_LENGTH,
  MAX_REPLY_SUBJECT_LENGTH,
  ReplyErrors,
  checkReply,
  replyErrorsOf,
} from '../../core/messages/reply-rules';
import { BadgesService } from '../../core/navigation/badges.service';
import { ToastService } from '../../core/ui/toast.service';
import { ConfirmDialogComponent } from '../../shared/confirm-dialog/confirm-dialog.component';
import { PageHeaderComponent } from '../../shared/page-header/page-header.component';
import { FadeInDirective, fadeOut } from '../../shared/motion/fade-in.directive';
import { DetailSkeletonComponent } from '../../shared/skeleton/detail-skeleton.component';

/** Fenêtre ouverte : aperçu de la réponse, ou suppression. */
type DialogKind = 'send' | 'remove';

/** Action de la carte du message en cours (boutons désactivés pendant la requête). */
type MessageAction = 'unread' | 'archive' | 'unarchive';

/** Erreurs qui laissent la fenêtre d'aperçu ouverte : on peut réessayer. */
const RETRYABLE = new Set<ApiError['code']>([
  'TOO_MANY_REQUESTS',
  'NETWORK_ERROR',
  'INTERNAL_ERROR',
  'EMAIL_DELIVERY_FAILED',
  'UNKNOWN_ERROR',
]);

const EMAIL_NOT_SENT =
  "La réponse est gardée dans l'historique, mais l'e-mail n'est pas parti. Réessayez plus tard, ou contactez le client autrement.";

const ID = /^[1-9]\d{0,9}$/;

/**
 * Un message du formulaire de contact (`/messages/12`, aussi ouvert par le lien de l'e-mail
 * « Nouveau message » de l'API), comme le détail du template : sujet et date, nom, e-mail et
 * téléphone cliquables, « Marquer non lu », « Archiver » / « Remettre dans la boîte », texte du
 * client, réponses déjà envoyées, carte « Répondre ».
 *
 * L'API marque le message lu à l'ouverture. Avec messages.reply : la carte « Répondre » (modèle
 * de l'API à compléter ; « Envoyer la réponse » ouvre l'aperçu exact de l'e-mail avant l'envoi) et
 * « Supprimer » sur un message archivé. Répondre à un message archivé : l'aperçu prévient qu'il
 * reviendra dans la boîte de réception ; à la confirmation, il y est remis, puis la réponse part. Avec messages.read seul : lecture, non lu, archivage.
 */
@Component({
  selector: 'ry-message-detail-page',
  imports: [
    RouterLink,
    PageHeaderComponent,
    ConfirmDialogComponent,
    DetailSkeletonComponent,
    FadeInDirective,
  ],
  templateUrl: './message-detail-page.component.html',
  styleUrl: './message-detail-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'page' },
})
export class MessageDetailPageComponent {
  private readonly api = inject(MessagesApi);
  private readonly listState = inject(MessageListStateService);
  private readonly session = inject(SessionService);
  private readonly badges = inject(BadgesService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  /** Identifiant de l'adresse (`/messages/:id`). */
  readonly id = input.required<string>();

  protected readonly ready = signal(false);
  protected readonly message = signal<MessageDetail | null>(null);
  protected readonly notFound = signal(false);
  protected readonly loadError = signal<string | null>(null);
  protected readonly panelError = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);
  protected readonly action = signal<MessageAction | null>(null);

  /** Brouillon de réponse, prérempli avec le modèle de l'API. */
  protected readonly draft = signal<ReplyPreview | null>(null);
  protected readonly draftError = signal<string | null>(null);
  protected readonly subject = signal('');
  protected readonly body = signal('');
  protected readonly replyErrors = signal<ReplyErrors>({});

  protected readonly dialog = signal<DialogKind | null>(null);
  protected readonly dialogPending = signal(false);
  protected readonly dialogError = signal<string | null>(null);

  protected readonly subjectMaxLength = MAX_REPLY_SUBJECT_LENGTH;
  protected readonly bodyMaxLength = MAX_REPLY_LENGTH;
  protected readonly canReply = computed(() => this.session.can('messages.reply'));
  /** En-tête du template : « 3 non lus » (pastille du menu). */
  protected readonly unreadLabel = computed(() => {
    const unread = this.badges.count('unreadMessages');
    return unread === null ? '' : unreadLabel(unread);
  });

  protected readonly view = computed(() => {
    const message = this.message();
    if (!message) {
      return null;
    }
    const replies = replyItems(message.replies);
    return {
      name: message.fullName,
      email: message.email,
      mailto: `mailto:${message.email}`,
      phone: message.phone,
      tel: message.phone ? phoneHref(message.phone) : null,
      kicker: `${message.subjectLabel} · ${receivedLabel(message.receivedAt)}`,
      body: message.body,
      archived: message.isArchived,
      replies,
      replyTitle: message.repliedAt ? 'Répondre à nouveau' : 'Répondre',
      removeText:
        replies.length > 1
          ? `Le message et ses ${replies.length} réponses sont effacés définitivement.`
          : replies.length === 1
            ? 'Le message et sa réponse sont effacés définitivement.'
            : 'Le message est effacé définitivement.',
    };
  });

  /**
   * Historique : à partir de 2 réponses, les plus anciennes sont repliées sur une ligne (sauf
   * celles en échec d'envoi) ; la dernière reste ouverte. Ids des réponses repliables ouvertes.
   */
  protected readonly openReplies = signal<ReadonlySet<number>>(new Set());
  /** Réponses repliables du message affiché. */
  private readonly collapsibleIds = computed(
    () =>
      this.view()
        ?.replies.filter((reply) => reply.collapsible)
        .map((reply) => reply.id) ?? [],
  );
  /** « Tout déplier » / « Tout replier » : seulement s'il y a des réponses repliables. */
  protected readonly toggleAllLabel = computed(() => {
    const ids = this.collapsibleIds();
    if (!ids.length) {
      return null;
    }
    const open = this.openReplies();
    return ids.every((id) => open.has(id)) ? 'Tout replier' : 'Tout déplier';
  });

  protected isReplyOpen(reply: ReplyItem): boolean {
    return !reply.collapsible || this.openReplies().has(reply.id);
  }

  protected toggleReply(id: number): void {
    this.openReplies.update((open) => {
      const next = new Set(open);
      if (!next.delete(id)) {
        next.add(id);
      }
      return next;
    });
  }

  protected toggleAllReplies(): void {
    const ids = this.collapsibleIds();
    this.openReplies.set(this.toggleAllLabel() === 'Tout déplier' ? new Set(ids) : new Set());
  }

  protected readonly fadeOut = fadeOut;

  protected readonly languageNote = computed(() => {
    const draft = this.draft();
    return draft && draft.language !== 'fr'
      ? `Le client a écrit en ${LANGUAGE_NAMES[draft.language]} : le modèle de réponse est en ${LANGUAGE_NAMES[draft.language]}.`
      : null;
  });

  /** Retour à la liste, avec ses filtres si on en vient. */
  protected readonly back = computed(() => {
    const list = this.listState.last();
    const archived = list?.archived ?? this.message()?.isArchived ?? false;
    return {
      label: backLabel(archived),
      params: list?.params ?? (archived ? { folder: 'archived' } : {}),
    };
  });

  /** Message précédent et suivant dans la dernière liste (absents si ouvert directement). */
  protected readonly position = computed(() => {
    const list = this.listState.last();
    const id = this.message()?.id;
    const index = list && id ? list.ids.indexOf(id) : -1;
    if (!list || index < 0) {
      return null;
    }
    return { previous: list.ids[index - 1] ?? null, next: list.ids[index + 1] ?? null };
  });

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.load(id));
    });
  }

  protected async load(raw: string = this.id()): Promise<void> {
    // Passage au message suivant : l'ancien reste affiché jusqu'à l'arrivée du nouveau (pas de
    // page vide puis remplie, qui ferait sauter la mise en page).
    if (!this.message()) {
      this.ready.set(false);
    }
    this.dialog.set(null);
    this.panelError.set(null);
    this.notice.set(null);
    this.draftError.set(null);
    this.replyErrors.set({});
    if (!ID.test(raw)) {
      this.showLoadError(new ApiError(404, 'MESSAGE_NOT_FOUND'));
      this.ready.set(true);
      return;
    }
    const id = Number(raw);
    // Message et modèle de réponse demandés ensemble : un seul affichage de la page.
    const draft = this.canReply() ? this.api.replyPreview(id).catch(toApiError) : null;
    try {
      this.setMessage(await this.api.get(id));
      // L'ouverture a marqué le message lu : la pastille du menu change.
      void this.badges.load();
    } catch (error) {
      this.showLoadError(toApiError(error));
    }
    if (draft && this.message()?.id === id) {
      this.applyDraft(id, await draft);
    } else {
      this.draft.set(null);
    }
    this.ready.set(true);
  }

  /** Modèle de réponse de l'API (dans la langue du message). */
  protected async loadDraft(id: number | undefined = this.message()?.id): Promise<void> {
    if (id === undefined) {
      return;
    }
    this.draftError.set(null);
    this.applyDraft(id, await this.api.replyPreview(id).catch(toApiError));
  }

  private applyDraft(id: number, draft: ReplyPreview | ApiError): void {
    if (this.message()?.id !== id) {
      return;
    }
    if (draft instanceof ApiError) {
      this.draft.set(null);
      this.draftError.set(draft.message);
      return;
    }
    this.draft.set(draft);
    this.subject.set(draft.subject);
    this.body.set(draft.body);
  }

  protected setSubject(value: string): void {
    this.subject.set(value);
    this.clearReplyError('subject');
  }

  protected setBody(value: string): void {
    this.body.set(value);
    this.clearReplyError('body');
  }

  private clearReplyError(field: 'subject' | 'body'): void {
    if (this.replyErrors()[field]) {
      const rest = { ...this.replyErrors() };
      delete rest[field];
      this.replyErrors.set(rest);
    }
  }

  // ── Réponse

  /** Contrôle comme l'API, puis aperçu exact de l'e-mail. */
  protected previewReply(): void {
    const draft = this.draft();
    if (!draft) {
      return;
    }
    const errors = checkReply({ subject: this.subject(), body: this.body() }, draft.body);
    this.replyErrors.set(errors);
    this.notice.set(null);
    this.panelError.set(null);
    if (errors.subject || errors.body) {
      focusField(errors.subject ? 'reply-subject' : 'reply-body');
      return;
    }
    this.openDialog('send');
  }

  private async sendReply(message: MessageDetail): Promise<void> {
    const draft = this.draft();
    const restored = message.isArchived;
    if (restored) {
      // D'abord remis dans la boîte : si l'envoi échoue ensuite, la page le montre déjà sorti des
      // archives (un nouvel essai n'affiche plus l'avertissement).
      this.setMessage(await this.api.unarchive(message.id));
      this.listState.forget(message.id);
      void this.badges.load();
    }
    const result = await this.api.reply(message.id, {
      subject: this.subject().trim(),
      body: this.body(),
    });
    this.setMessage(result);
    this.dialog.set(null);
    if (result.emailSent) {
      this.toast.show(
        restored
          ? `Réponse envoyée à ${message.fullName} · message remis dans la boîte de réception`
          : `Réponse envoyée à ${message.fullName}`,
      );
      // Carte remise à zéro : de nouveau le modèle.
      if (draft) {
        this.subject.set(draft.subject);
        this.body.set(draft.body);
      }
    } else {
      this.notice.set(EMAIL_NOT_SENT);
    }
  }

  // ── Actions de la carte du message

  protected async run(kind: MessageAction): Promise<void> {
    const message = this.message();
    if (!message || this.action()) {
      return;
    }
    this.action.set(kind);
    this.panelError.set(null);
    this.notice.set(null);
    try {
      switch (kind) {
        case 'unread':
          await this.api.markUnread(message.id);
          this.toast.show('Message marqué comme non lu');
          break;
        case 'archive':
          await this.api.archive(message.id);
          this.listState.forget(message.id);
          this.toast.show('Message archivé · à retrouver dans « Archivés »');
          break;
        case 'unarchive':
          await this.api.unarchive(message.id);
          this.listState.forget(message.id);
          this.toast.show('Message remis dans la boîte de réception');
          break;
      }
      void this.badges.load();
      await this.router.navigate(['/messages'], { queryParams: this.back().params });
    } catch (error) {
      const apiError = toApiError(error);
      this.panelError.set(apiError.message);
      await this.afterRefusal(apiError);
    } finally {
      this.action.set(null);
    }
  }

  // ── Fenêtres

  protected openDialog(kind: DialogKind): void {
    this.dialogError.set(null);
    this.panelError.set(null);
    this.dialog.set(kind);
  }

  protected closeDialog(): void {
    if (!this.dialogPending()) {
      this.dialog.set(null);
      this.dialogError.set(null);
    }
  }

  protected async confirmDialog(): Promise<void> {
    const message = this.message();
    const kind = this.dialog();
    if (!message || !kind || this.dialogPending()) {
      return;
    }
    this.dialogPending.set(true);
    this.dialogError.set(null);
    try {
      if (kind === 'send') {
        await this.sendReply(message);
      } else {
        await this.api.remove(message.id);
        this.listState.forget(message.id);
        this.dialog.set(null);
        this.toast.show('Message supprimé');
        await this.router.navigate(['/messages'], { queryParams: this.back().params });
      }
    } catch (error) {
      const apiError = toApiError(error);
      if (RETRYABLE.has(apiError.code)) {
        this.dialogError.set(apiError.message);
        return;
      }
      this.dialog.set(null);
      if (kind === 'send' && apiError.code === 'VALIDATION_FAILED') {
        // Chaque refus sous son champ, dans la carte « Répondre ».
        const errors = replyErrorsOf(apiError);
        this.replyErrors.set(errors);
        if (!errors.subject && !errors.body) {
          this.panelError.set(apiError.message);
        }
      } else {
        this.panelError.set(apiError.message);
      }
      await this.afterRefusal(apiError);
    } finally {
      this.dialogPending.set(false);
    }
  }

  /** Refus de l'API : droits ou état changés depuis l'affichage. Profil et message rechargés. */
  private async afterRefusal(error: ApiError): Promise<void> {
    if (error.code === 'MESSAGE_NOT_FOUND') {
      this.showLoadError(error);
      return;
    }
    if (error.status === 403) {
      await this.session.reloadProfile().catch(() => null);
    }
    const message = this.message();
    if (message && error.status === 409) {
      try {
        this.setMessage(await this.api.get(message.id));
      } catch (reloadError) {
        this.showLoadError(toApiError(reloadError));
      }
    }
  }

  private setMessage(message: MessageDetail): void {
    // Autre message : ses réponses anciennes repartent repliées.
    if (message.id !== this.message()?.id) {
      this.openReplies.set(new Set());
    }
    this.message.set(message);
    this.notFound.set(false);
    this.loadError.set(null);
  }

  private showLoadError(error: ApiError): void {
    const missing = error.code === 'MESSAGE_NOT_FOUND' || error.code === 'INVALID_ID';
    this.notFound.set(missing);
    this.loadError.set(missing ? null : error.message);
    if (missing) {
      this.message.set(null);
    }
  }
}

/** Focus sur le champ refusé (après l'affichage de l'erreur). */
function focusField(id: string): void {
  queueMicrotask(() => document.getElementById(id)?.focus());
}
