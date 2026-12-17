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
import { NgTemplateOutlet } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { mainPhotoView } from '../../core/accommodations/accommodation-labels';
import { SessionService } from '../../core/auth/session.service';
import { RuntimeConfigService } from '../../core/config/runtime-config.service';
import { ApiError, toApiError } from '../../core/http/api-error';
import { BadgesService } from '../../core/navigation/badges.service';
import { DECLINE_REASONS, conflictNights } from '../../core/reservations/reservation-labels';
import { ReservationListStateService } from '../../core/reservations/reservation-list-state.service';
import { ReservationLookupsService } from '../../core/reservations/reservation-lookups.service';
import {
  extraFieldMessage,
  refusalMessage,
  reservationFieldMessage,
} from '../../core/reservations/reservation-errors';
import { normalizeReference } from '../../core/reservations/reservation-rules';
import { ReservationsApi } from '../../core/reservations/reservations-api';
import {
  DeclineReason,
  ExtraChoice,
  MailPreview,
  ReservationActionResult,
  ReservationDetail,
} from '../../core/reservations/reservations.model';
import { ToastService } from '../../core/ui/toast.service';
import { ConfirmDialogComponent } from '../../shared/confirm-dialog/confirm-dialog.component';
import { PageHeaderComponent } from '../../shared/page-header/page-header.component';
import {
  FormResult,
  ReservationFormDialogComponent,
} from '../../shared/reservation-form/reservation-form-dialog.component';
import {
  ExtraOption,
  ExtrasDraft,
  MAX_EXTRA_DAYS,
  draftOf,
  extraOfField,
  extraOptions,
  extrasRequest,
  hasUneditableLine,
  sameExtras,
  toggleInDraft,
} from './extras-choice';
import { reservationView } from './reservation-view';
import { FadeInDirective } from '../../shared/motion/fade-in.directive';
import { DetailSkeletonComponent } from '../../shared/skeleton/detail-skeleton.component';

/** Fenêtre ouverte sur la fiche. */
type DialogKind = 'confirm' | 'decline' | 'cancel' | 'reset' | 'remove' | 'extras' | 'edit';

/** Fenêtres avec l'e-mail au client relu avant l'envoi. */
type MailKind = Extract<DialogKind, 'confirm' | 'decline' | 'cancel'>;

function isMailKind(kind: DialogKind | null): kind is MailKind {
  return kind === 'confirm' || kind === 'decline' || kind === 'cancel';
}

/** Erreurs qui laissent la fenêtre ouverte : on peut corriger et réessayer. */
const RETRYABLE = new Set<ApiError['code']>([
  'VALIDATION_FAILED',
  'TOO_MANY_REQUESTS',
  'NETWORK_ERROR',
  'INTERNAL_ERROR',
  'EMAIL_DELIVERY_FAILED',
  'UNKNOWN_ERROR',
]);

/** Jours d'un service à la journée incorrects (contrôle avant l'envoi). */
const DAYS_ERROR = `Indiquez entre 1 et ${MAX_EXTRA_DAYS} jours, ou laissez vide (inconnu).`;

/** Message quand l'API dit qu'aucun e-mail n'est parti alors qu'il était demandé. */
const EMAIL_NOT_SENT = "L'e-mail n'est pas parti : prévenez le client autrement.";

/** Refus 409 INVALID_RESERVATION_STATUS d'une demande passée en EXPIRED entre-temps. */
const EXPIRED_REFUSAL =
  'Cette demande a expiré : le séjour est passé sans réponse. Elle ne peut plus être confirmée, refusée, annulée ni modifiée ; seule la note interne reste modifiable.';

/**
 * Fiche d'une réservation (`/reservations/RY-0001`, aussi ouverte par les liens des e-mails de
 * l'API) : séjour, client, montant et services de l'API, demandes du client, note interne.
 *
 * Avec reservations.manage : confirmer ou refuser, demande du site comme saisie en attente (motif
 * du refus, e-mail au client relu et modifiable avant l'envoi, coché d'office pour une demande du
 * site), annuler (même fenêtre d'e-mail que le refus), remettre en attente, modifier, changer les
 * services, supprimer une saisie manuelle. Avec reservations.view seul : lecture.
 *
 * Demande expirée (EXPIRED, posée chaque nuit par l'API) : aucune action sur la réservation,
 * seulement « Demande expirée : le séjour est passé sans réponse. », « Écrire au client » (pour
 * s'excuser ou proposer d'autres dates) et « Supprimer » pour une saisie ; la note reste modifiable.
 *
 * Après un refus de l'API (statut changé entre-temps, chambres prises, demande expirée…), le
 * message traduit s'affiche et la fiche est rechargée.
 */
@Component({
  selector: 'ry-reservation-detail-page',
  imports: [
    NgTemplateOutlet,
    RouterLink,
    PageHeaderComponent,
    ConfirmDialogComponent,
    ReservationFormDialogComponent,
    FadeInDirective,
    DetailSkeletonComponent,
  ],
  templateUrl: './reservation-detail-page.component.html',
  styleUrl: './reservation-detail-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'page' },
})
export class ReservationDetailPageComponent {
  private readonly api = inject(ReservationsApi);
  private readonly runtimeConfig = inject(RuntimeConfigService);
  private readonly lookups = inject(ReservationLookupsService);
  private readonly listState = inject(ReservationListStateService);
  private readonly session = inject(SessionService);
  private readonly badges = inject(BadgesService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  /** Référence de l'adresse (`/reservations/:reference`). */
  readonly reference = input.required<string>();
  /**
   * `?action=confirm` (bouton « Confirmer » du tableau de bord) : la fenêtre de confirmation
   * s'ouvre dès la fiche chargée, si la demande est en attente et la personne peut la gérer.
   */
  readonly action = input<string>();

  protected readonly ready = signal(false);
  protected readonly reservation = signal<ReservationDetail | null>(null);
  protected readonly notFound = signal(false);
  protected readonly loadError = signal<string | null>(null);
  protected readonly panelError = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);

  protected readonly noteDraft = signal('');
  protected readonly noteSaving = signal(false);
  protected readonly noteError = signal<string | null>(null);

  protected readonly dialog = signal<DialogKind | null>(null);
  protected readonly dialogPending = signal(false);
  protected readonly dialogError = signal<string | null>(null);

  /** Fenêtre d'e-mail (confirmer, refuser, annuler). */
  protected readonly preview = signal<MailPreview | null>(null);
  protected readonly previewPending = signal(false);
  protected readonly previewError = signal<string | null>(null);
  protected readonly declineReason = signal<DeclineReason>('FULLY_BOOKED');
  protected readonly subject = signal('');
  protected readonly body = signal('');
  protected readonly sendEmail = signal(false);
  protected readonly subjectError = signal<string | null>(null);
  protected readonly bodyError = signal<string | null>(null);
  protected readonly declineReasons = DECLINE_REASONS;

  /** Fenêtre « Services ». */
  protected readonly extraChoices = signal<readonly ExtraOption[] | null>(null);
  protected readonly extrasDraft = signal<ExtrasDraft>({ selected: new Set(), days: {} });
  protected readonly extrasSendEmail = signal(false);
  /** Services envoyés au dernier enregistrement (pour situer les erreurs « extras.N »). */
  private sentExtras: readonly ExtraChoice[] = [];
  /** Erreur de chaque service (code → phrase), sous sa ligne. */
  protected readonly extraErrors = signal<Readonly<Record<string, string>>>({});
  /** Erreur sous la case « Envoyer l'e-mail au client ». */
  protected readonly sendError = signal<string | null>(null);

  protected readonly canManage = computed(() => this.session.can('reservations.manage'));
  protected readonly view = computed(() => {
    const reservation = this.reservation();
    return reservation ? reservationView(reservation, new Date().getUTCFullYear()) : null;
  });
  /** Photo de l'hébergement à côté du séjour (comme le template) ; null : rien. */
  protected readonly photo = computed(() => {
    const accommodation = this.reservation()?.accommodation;
    return accommodation?.photo
      ? mainPhotoView(this.runtimeConfig.config.siteUrl, accommodation.photo, accommodation.nameFr)
      : null;
  });
  protected readonly noteDirty = computed(
    () => this.noteDraft().trim() !== (this.reservation()?.internalNote ?? ''),
  );
  protected readonly extrasLocked = computed(() =>
    hasUneditableLine(this.reservation()?.extras ?? []),
  );

  /** Position dans la dernière liste affichée (absente si la fiche est ouverte directement). */
  protected readonly position = computed(() => {
    const list = this.listState.last();
    const reference = this.reservation()?.reference;
    const index = list && reference ? list.references.indexOf(reference) : -1;
    if (!list || index < 0) {
      return null;
    }
    return {
      label: `${index + 1} / ${list.references.length}`,
      previous: list.references[index - 1] ?? null,
      next: list.references[index + 1] ?? null,
    };
  });
  protected readonly listParams = computed(() => this.listState.last()?.params ?? {});

  constructor() {
    effect(() => {
      const reference = this.reference();
      untracked(() => void this.load(reference));
    });
  }

  protected async load(raw: string = this.reference()): Promise<void> {
    const reference = normalizeReference(raw);
    this.ready.set(false);
    this.closeAll();
    this.panelError.set(null);
    this.notice.set(null);
    if (!reference) {
      this.showLoadError(new ApiError(404, 'RESERVATION_NOT_FOUND'));
      this.ready.set(true);
      return;
    }
    try {
      this.setReservation(await this.api.get(reference));
    } catch (error) {
      this.showLoadError(toApiError(error));
    }
    this.ready.set(true);
    this.applyAction();
  }

  /** Action demandée par l'adresse, retirée de l'adresse ensuite (pas de réouverture au retour). */
  private applyAction(): void {
    if (untracked(this.action) !== 'confirm') {
      return;
    }
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { action: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    if (this.reservation()?.status === 'PENDING' && this.canManage()) {
      this.open('confirm');
    }
  }

  private async reload(): Promise<void> {
    const reservation = this.reservation();
    if (!reservation) {
      return;
    }
    try {
      this.setReservation(await this.api.get(reservation.reference));
    } catch (error) {
      this.showLoadError(toApiError(error));
    }
  }

  // ── Note interne

  protected async saveNote(): Promise<void> {
    const reservation = this.reservation();
    if (!reservation || this.noteSaving() || !this.noteDirty()) {
      return;
    }
    this.noteSaving.set(true);
    this.noteError.set(null);
    try {
      const note = this.noteDraft().trim();
      this.setReservation(await this.api.updateNote(reservation.reference, note || null));
      this.toast.show(note ? 'Note enregistrée' : 'Note effacée');
    } catch (error) {
      const apiError = toApiError(error);
      this.noteError.set(apiError.fieldMessage('internalNote') ?? refusalMessage(apiError));
      await this.afterRefusal(apiError);
    } finally {
      this.noteSaving.set(false);
    }
  }

  // ── Fenêtres

  protected open(kind: DialogKind): void {
    this.panelError.set(null);
    this.notice.set(null);
    this.dialogError.set(null);
    this.dialog.set(kind);
    if (isMailKind(kind)) {
      // Coché d'office pour une demande du site, décoché pour une saisie manuelle.
      const reservation = this.reservation();
      this.sendEmail.set(reservation?.source === 'WEBSITE');
      this.declineReason.set('FULLY_BOOKED');
      void this.loadPreview();
    } else if (kind === 'extras') {
      void this.openExtras();
    }
  }

  protected close(): void {
    if (!this.dialogPending()) {
      this.closeAll();
    }
  }

  private closeAll(): void {
    this.dialog.set(null);
    this.dialogError.set(null);
    this.preview.set(null);
    this.previewError.set(null);
    this.subjectError.set(null);
    this.bodyError.set(null);
    this.extraChoices.set(null);
    this.extraErrors.set({});
    this.sendError.set(null);
  }

  protected async loadPreview(): Promise<void> {
    const reservation = this.reservation();
    const kind = this.dialog();
    if (!reservation || !isMailKind(kind)) {
      return;
    }
    this.previewPending.set(true);
    this.previewError.set(null);
    try {
      const preview =
        kind === 'confirm'
          ? await this.api.confirmationPreview(reservation.reference)
          : kind === 'decline'
            ? await this.api.declinePreview(reservation.reference, this.declineReason())
            : await this.api.cancellationPreview(reservation.reference);
      if (this.dialog() !== kind) {
        return;
      }
      this.preview.set(preview);
      this.subject.set(preview.subject);
      this.body.set(preview.body);
      this.subjectError.set(null);
      this.bodyError.set(null);
      if (!preview.canSend) {
        this.sendEmail.set(false);
      }
    } catch (error) {
      this.previewError.set(toApiError(error).message);
    } finally {
      this.previewPending.set(false);
    }
  }

  protected changeReason(reason: DeclineReason): void {
    this.declineReason.set(reason);
    void this.loadPreview();
  }

  protected confirmLabel(kind: MailKind): string {
    const verb = { confirm: 'Confirmer', decline: 'Refuser', cancel: 'Annuler le séjour' }[kind];
    return this.sendEmail() ? `${verb} et envoyer` : `${verb} sans e-mail`;
  }

  private async openExtras(): Promise<void> {
    const reservation = this.reservation();
    if (!reservation) {
      return;
    }
    this.extrasDraft.set(draftOf(reservation.extras));
    this.extrasSendEmail.set(false);
    this.previewPending.set(true);
    try {
      const online = await this.lookups.extras();
      if (this.dialog() === 'extras') {
        this.extraChoices.set(extraOptions(online, reservation.extras));
      }
    } catch (error) {
      this.dialogError.set(`Les services n'ont pas pu être chargés. ${toApiError(error).message}`);
    } finally {
      this.previewPending.set(false);
    }
  }

  protected toggleExtra(option: ExtraOption, checked: boolean): void {
    const nights = this.reservation()?.nights ?? 1;
    this.extrasDraft.update((draft) => toggleInDraft(draft, option, checked, nights));
    this.clearExtraError(option.code);
  }

  private clearExtraError(code: string): void {
    if (this.extraErrors()[code]) {
      this.extraErrors.update((errors) => {
        const rest = { ...errors };
        delete rest[code];
        return rest;
      });
    }
  }

  protected setDays(code: string, value: string): void {
    this.extrasDraft.update((draft) => ({ ...draft, days: { ...draft.days, [code]: value } }));
    this.clearExtraError(code);
  }

  /** Action confirmée dans une fenêtre. */
  protected async run(): Promise<void> {
    const reservation = this.reservation();
    const kind = this.dialog();
    if (!reservation || !kind || this.dialogPending() || this.previewPending()) {
      return;
    }
    if (isMailKind(kind) && !this.preview()) {
      return;
    }
    this.dialogPending.set(true);
    this.dialogError.set(null);
    this.subjectError.set(null);
    this.bodyError.set(null);
    this.sendError.set(null);
    try {
      const done = await this.perform(kind, reservation);
      this.dialogPending.set(false);
      if (done) {
        this.closeAll();
      }
    } catch (error) {
      const apiError = toApiError(error);
      this.dialogPending.set(false);
      if (RETRYABLE.has(apiError.code)) {
        this.showFieldErrors(kind, apiError);
      } else {
        this.closeAll();
        this.panelError.set(this.describe(apiError));
        await this.afterRefusal(apiError);
        if (
          apiError.code === 'INVALID_RESERVATION_STATUS' &&
          this.reservation()?.status === 'EXPIRED'
        ) {
          this.panelError.set(EXPIRED_REFUSAL);
        }
      }
    }
  }

  /** Vrai si la fenêtre peut se fermer (faux : correction demandée dans la fenêtre). */
  private async perform(kind: DialogKind, reservation: ReservationDetail): Promise<boolean> {
    const reference = reservation.reference;
    const email = this.sendEmail()
      ? { sendEmail: true, subject: this.subject(), body: this.body() }
      : { sendEmail: false };
    switch (kind) {
      case 'confirm':
        this.afterAction(await this.api.confirm(reference, email), 'Réservation confirmée');
        return true;
      case 'decline':
        this.afterAction(
          await this.api.decline(reference, this.declineReason(), email),
          'Demande refusée',
        );
        return true;
      case 'cancel':
        this.afterAction(await this.api.cancel(reference, email), 'Séjour annulé · dates libérées');
        return true;
      case 'reset':
        this.setReservation(await this.api.resetToPending(reference));
        this.toast.show(
          reservation.source === 'WEBSITE'
            ? `Demande ${reference} remise en « nouvelle »`
            : `Réservation ${reference} remise en attente`,
        );
        void this.badges.load();
        return true;
      case 'remove':
        await this.api.remove(reference);
        this.listState.forget(reference);
        void this.badges.load();
        this.toast.show(`Réservation ${reference} supprimée · dates libérées`);
        await this.router.navigate(['/reservations'], { queryParams: this.listParams() });
        return true;
      case 'extras':
        return this.saveExtras(reservation);
      case 'edit':
        return false;
    }
  }

  private async saveExtras(reservation: ReservationDetail): Promise<boolean> {
    const choices = this.extraChoices();
    if (!choices) {
      return false;
    }
    const request = extrasRequest(choices, this.extrasDraft());
    if ('invalidDays' in request) {
      this.extraErrors.set({ [request.invalidDays]: DAYS_ERROR });
      this.dialogError.set(`${this.extraName(request.invalidDays)} : ${DAYS_ERROR.toLowerCase()}`);
      return false;
    }
    this.extraErrors.set({});
    this.sentExtras = request.extras;
    if (sameExtras(reservation.extras, request.extras)) {
      return true;
    }
    // L'API n'accepte le choix d'e-mail que sur une réservation confirmée (sinon NOT_APPLICABLE).
    const confirmed = reservation.status === 'CONFIRMED';
    const sendEmail = confirmed && this.extrasSendEmail();
    this.afterAction(
      await this.api.updateExtras(
        reservation.reference,
        request.extras,
        confirmed ? { sendEmail } : {},
      ),
      'Services mis à jour',
      sendEmail,
    );
    return true;
  }

  /** Fenêtre de saisie : réservation modifiée. */
  protected edited(result: FormResult): void {
    this.closeAll();
    if (result.kind === 'updated' && result.reservation) {
      this.afterAction(result.reservation, 'Réservation mise à jour', result.emailRequested);
    }
  }

  /**
   * Après une action qui peut envoyer un e-mail : fiche à jour, message, et avertissement si
   * l'e-mail demandé n'est pas parti.
   */
  private afterAction(
    result: ReservationActionResult,
    message: string,
    emailRequested = this.sendEmail(),
  ): void {
    this.setReservation(result);
    void this.badges.load();
    if (emailRequested && !result.emailSent) {
      this.notice.set(`${message}. ${EMAIL_NOT_SENT}`);
      this.toast.show(message);
      return;
    }
    this.toast.show(result.emailSent ? `${message} · e-mail envoyé au client` : message);
  }

  /**
   * Refus de l'API qui laisse la fenêtre ouverte : chaque erreur sous son champ (objet, texte,
   * case d'envoi, jours d'un service), et un message d'ensemble qui nomme ce qui est refusé.
   */
  private showFieldErrors(kind: DialogKind, error: ApiError): void {
    const message = (field: string) => {
      const code = error.fields[field];
      return code === undefined ? null : reservationFieldMessage(field, code);
    };
    this.subjectError.set(message('subject'));
    this.bodyError.set(message('body'));
    this.sendError.set(isMailKind(kind) ? message('sendEmail') : null);
    const extraErrors: Record<string, string> = {};
    if (kind === 'extras') {
      for (const [field, code] of Object.entries(error.fields)) {
        const extra = extraOfField(field, this.sentExtras);
        if (extra && !extraErrors[extra]) {
          extraErrors[extra] = extraFieldMessage(field, code);
        }
      }
    }
    this.extraErrors.set(extraErrors);
    const shown = (field: string) =>
      (field === 'subject' && !!this.subjectError()) ||
      (field === 'body' && !!this.bodyError()) ||
      (field === 'sendEmail' && !!this.sendError()) ||
      (kind === 'extras' && extraOfField(field, this.sentExtras) !== null);
    // Message d'ensemble : chaque service refusé par son nom, puis ce qui n'a pas de case.
    const named = Object.entries(extraErrors).map(
      ([code, text]) => `${this.extraName(code)} : ${text.charAt(0).toLowerCase()}${text.slice(1)}`,
    );
    const hidden = Object.keys(error.fields).some((field) => !shown(field));
    const rest = hidden || !named.length ? [refusalMessage(error, shown)] : [];
    this.dialogError.set([...named, ...rest].join(' '));
  }

  /** Nom d'un service de la fenêtre « Services ». */
  private extraName(code: string): string {
    return this.extraChoices()?.find((option) => option.code === code)?.name ?? code;
  }

  private describe(error: ApiError): string {
    if (error.code === 'NOT_ENOUGH_ROOMS' && error.conflicts.length) {
      return `${error.message} Nuits complètes : ${conflictNights(
        error.conflicts,
        new Date().getUTCFullYear(),
      )}.`;
    }
    return refusalMessage(error);
  }

  /** Refus de l'API : droits ou état changés depuis l'affichage. Profil et fiche rechargés. */
  private async afterRefusal(error: ApiError): Promise<void> {
    if (error.code === 'RESERVATION_NOT_FOUND') {
      this.showLoadError(error);
      return;
    }
    if (error.status === 403) {
      await this.session.reloadProfile().catch(() => null);
    }
    if (error.status >= 400 && error.status < 500 && error.code !== 'TOO_MANY_REQUESTS') {
      await this.reload();
    }
  }

  private setReservation(reservation: ReservationDetail): void {
    const previous = this.reservation();
    this.reservation.set(reservation);
    if (
      previous?.reference !== reservation.reference ||
      previous.internalNote !== reservation.internalNote
    ) {
      this.noteDraft.set(reservation.internalNote ?? '');
    }
    this.notFound.set(false);
    this.loadError.set(null);
  }

  private showLoadError(error: ApiError): void {
    const missing = error.code === 'RESERVATION_NOT_FOUND' || error.code === 'INVALID_REFERENCE';
    this.notFound.set(missing);
    this.loadError.set(missing ? null : error.message);
    if (missing) {
      this.reservation.set(null);
    }
  }
}
