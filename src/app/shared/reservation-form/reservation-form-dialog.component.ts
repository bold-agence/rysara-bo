import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ReactiveFormsModule } from '@angular/forms';
import { AvailabilityApi } from '../../core/availability/availability-api';
import { BatchDetail } from '../../core/availability/availability.model';
import { ApiError, toApiError } from '../../core/http/api-error';
import {
  MAINTENANCE_REASONS,
  MANUAL_SOURCES,
  SOURCE_LABELS,
  amountLabel,
  conflictNights,
} from '../../core/reservations/reservation-labels';
import { refusalMessage } from '../../core/reservations/reservation-errors';
import { ReservationLookupsService } from '../../core/reservations/reservation-lookups.service';
import { ReservationsApi } from '../../core/reservations/reservations-api';
import {
  AccommodationOption,
  ReservationActionResult,
  ReservationDetail,
} from '../../core/reservations/reservations.model';
import { ConfirmDialogComponent } from '../confirm-dialog/confirm-dialog.component';
import {
  FIELD_ORDER,
  FormField,
  FormKind,
  MAX_ROOMS,
  batchErrors,
  batchFormValue,
  batchUpdateRequest,
  blockRequest,
  createRequest,
  formErrors,
  formFieldOf,
  formValueOf,
  hasChanges,
  isStarted,
  nextDay,
  quoteRequestOf,
  reservationForm,
  todayInDakar,
  updateRequest,
} from './reservation-form';

/** Ce que la fenêtre a enregistré. */
export type FormResult =
  | { readonly kind: 'created'; readonly reservation: ReservationDetail }
  | {
      readonly kind: 'updated';
      /** null : rien n'avait changé. */
      readonly reservation: ReservationActionResult | null;
      readonly emailRequested: boolean;
    }
  | { readonly kind: 'blocked'; readonly accommodation: string; readonly from: string; to: string }
  /** Indisponibilité modifiée (`changed` faux : rien n'avait changé). */
  | { readonly kind: 'batchUpdated'; readonly changed: boolean }
  /** Indisponibilité levée : supprimée (à venir) ou arrêtée dès aujourd'hui (commencée). */
  | { readonly kind: 'batchLifted'; readonly started: boolean };

/** Saisie préremplie (détail d'une nuit des disponibilités). */
export interface FormPreset {
  readonly kind: FormKind;
  readonly accommodationId: number | null;
  readonly from: string;
  readonly to: string;
}

/** Attente après la dernière saisie avant de demander l'estimation (choix validé). */
export const QUOTE_DELAY_MS = 400;

/** État de l'estimation affichée sous le montant. */
type Estimate =
  | { readonly state: 'manual' }
  | { readonly state: 'loading' }
  | { readonly state: 'amount'; readonly amount: number }
  | { readonly state: 'api' };

const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, index) => from + index);

/**
 * Fenêtre de saisie, comme celle du template (« Nouvelle réservation », « Modifier la
 * réservation », onglet « Indisponibilité ») :
 * - hébergements de `GET /admin/accommodations/options` : à la saisie, seulement ceux en ligne ;
 *   à la modification, aussi l'hébergement actuel s'il est hors ligne ;
 * - estimation en direct (« Estimation »), demandée au devis public 400 ms après la dernière
 *   saisie ; un montant tapé reste prioritaire ; sans devis possible : « Calculé par l'API à
 *   l'enregistrement » ;
 * - réservation confirmée modifiée : case « Envoyer la confirmation mise à jour au client »,
 *   décochée par défaut, sans aperçu ;
 * - erreurs de l'API sous les champs, ou en bas de la fenêtre (nuits complètes…) ;
 * - modification d'une indisponibilité (`batch`) : mêmes champs, règles de l'API (lot commencé :
 *   réouverture, motif et note seulement ; lot sur plusieurs hébergements : ceux-ci affichés sans
 *   se changer), et « Lever l'indisponibilité » avec confirmation dans la même fenêtre.
 */
@Component({
  selector: 'ry-reservation-form-dialog',
  imports: [ReactiveFormsModule, ConfirmDialogComponent],
  templateUrl: './reservation-form-dialog.component.html',
  styleUrl: './reservation-form-dialog.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReservationFormDialogComponent implements OnInit {
  private readonly api = inject(ReservationsApi);
  private readonly availability = inject(AvailabilityApi);
  private readonly lookups = inject(ReservationLookupsService);

  /** Réservation à modifier ; absente : nouvelle saisie. */
  readonly reservation = input<ReservationDetail | null>(null);
  /** Onglet « Indisponibilité » (nouvelle saisie, permission availability.edit). */
  readonly allowBlock = input(false);
  /** Onglet « Réservation » (permission reservations.manage) ; faux : indisponibilité seule. */
  readonly allowReservation = input(true);
  /** Hébergement, dates et onglet proposés à l'ouverture. */
  readonly preset = input<FormPreset | null>(null);
  /** Indisponibilité à modifier ou à lever (lot MAINTENANCE). */
  readonly batch = input<BatchDetail | null>(null);

  readonly saved = output<FormResult>();
  readonly dismissed = output<void>();

  protected readonly form = reservationForm();
  protected readonly controls = this.form.controls;
  private readonly value = toSignal(this.form.valueChanges, { initialValue: null });
  protected readonly kind = toSignal(this.controls.kind.valueChanges, {
    initialValue: this.controls.kind.value,
  });

  protected readonly accommodations = signal<readonly AccommodationOption[] | null>(null);
  protected readonly lookupError = signal<string | null>(null);
  protected readonly lookupPending = signal(false);
  protected readonly pending = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly fieldErrors = signal<Partial<Record<FormField, string>>>({});
  protected readonly estimate = signal<Estimate>({ state: 'api' });

  protected readonly sources = MANUAL_SOURCES.map((value) => ({
    value,
    label: SOURCE_LABELS[value],
  }));
  protected readonly reasons = MAINTENANCE_REASONS;
  protected readonly roomChoices = range(1, MAX_ROOMS);
  protected readonly adultChoices = range(1, 20);
  protected readonly childChoices = range(0, 20);
  protected readonly today = todayInDakar();
  /** Erreurs affichées sous la ligne chambres / adultes / enfants. */
  protected readonly guestFields = ['roomCount', 'adults', 'children'] as const;

  protected readonly isEdit = computed(() => this.reservation() !== null);
  protected readonly isBatch = computed(() => this.batch() !== null);
  protected readonly batchStarted = computed(() => {
    const batch = this.batch();
    return batch !== null && isStarted(batch);
  });
  /** Hébergements d'un lot qui ne se changent pas ici (plusieurs) : affichés en texte. */
  protected readonly batchNames = computed(() => {
    const batch = this.batch();
    return batch && batch.accommodations.length > 1
      ? batch.accommodations.map((accommodation) => accommodation.nameFr).join(', ')
      : null;
  });
  /** Confirmation de « Lever l'indisponibilité ». */
  protected readonly lifting = signal(false);
  protected readonly showTabs = computed(
    () => !this.isEdit() && !this.isBatch() && this.allowBlock() && this.allowReservation(),
  );
  /** Réouverture la plus proche : aujourd'hui pour un lot commencé, sinon après la 1re nuit. */
  protected readonly checkOutMin = computed(() => {
    this.value();
    return this.batchStarted() ? this.today : this.controls.checkIn.value || null;
  });
  protected readonly isBlock = computed(() => this.kind() === 'block');
  protected readonly isWebsite = computed(() => this.reservation()?.source === 'WEBSITE');
  protected readonly isOther = computed(() => {
    this.value();
    return this.controls.source.value === 'OTHER';
  });
  /** Case d'e-mail : réservation confirmée, client avec une adresse. */
  protected readonly canSendEmail = computed(() => {
    this.value();
    return this.reservation()?.status === 'CONFIRMED' && !!this.controls.email.value.trim();
  });

  /** Hébergements proposés : en ligne, plus l'hébergement actuel d'une saisie modifiée. */
  protected readonly choices = computed(() => {
    const currentId = this.reservation()?.accommodation.id ?? this.batch()?.accommodations[0]?.id;
    return (this.accommodations() ?? []).filter(
      (option) => option.isPublished || option.id === currentId,
    );
  });

  protected readonly kicker = computed(() => {
    const reservation = this.reservation();
    if (reservation) {
      return `Réservation ${reservation.reference}`;
    }
    return this.isBlock() || this.isBatch() ? 'Disponibilités' : 'Saisie manuelle';
  });
  protected readonly heading = computed(() => {
    if (this.isBatch()) {
      return this.lifting() ? "Lever l'indisponibilité" : "Modifier l'indisponibilité";
    }
    if (this.isEdit()) {
      return 'Modifier la réservation';
    }
    return this.isBlock() ? 'Rendre indisponible' : 'Nouvelle réservation';
  });
  protected readonly confirmLabel = computed(() => {
    if (this.isBatch()) {
      return this.lifting() ? 'Lever' : 'Enregistrer';
    }
    if (this.isEdit()) {
      return 'Enregistrer';
    }
    return this.isBlock() ? 'Rendre indisponible' : 'Enregistrer la réservation';
  });
  protected readonly estimateText = computed(() => {
    const estimate = this.estimate();
    switch (estimate.state) {
      case 'manual':
        return "Saisi à la main : il remplace l'estimation.";
      case 'loading':
        return 'Estimation en cours…';
      case 'amount':
        return `Estimation : ${amountLabel(estimate.amount)}`;
      case 'api':
        return "Calculé par l'API à l'enregistrement";
    }
  });

  private quoteTimer: ReturnType<typeof setTimeout> | null = null;
  private quoteSequence = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.clearQuoteTimer());
    this.form.valueChanges.subscribe(() => this.scheduleQuote());
  }

  ngOnInit(): void {
    const reservation = this.reservation();
    const batch = this.batch();
    const preset = this.preset();
    if (reservation) {
      this.form.patchValue(formValueOf(reservation), { emitEvent: false });
    } else if (batch) {
      this.form.patchValue(batchFormValue(batch), { emitEvent: false });
      // Le signal `kind` suit les événements du champ : celui-ci est émis.
      this.controls.kind.setValue('block');
      if (isStarted(batch)) {
        for (const control of [
          this.controls.accommodationId,
          this.controls.checkIn,
          this.controls.roomCount,
        ]) {
          control.disable({ emitEvent: false });
        }
      }
    } else if (preset) {
      this.form.patchValue(
        { accommodationId: preset.accommodationId, checkIn: preset.from, checkOut: preset.to },
        { emitEvent: false },
      );
      this.controls.kind.setValue(this.allowReservation() ? preset.kind : 'block');
    } else {
      if (!this.allowReservation()) {
        this.controls.kind.setValue('block');
      }
      const today = this.today;
      this.form.patchValue({ checkIn: today, checkOut: nextDay(today) }, { emitEvent: false });
    }
    this.form.updateValueAndValidity();
    void this.loadAccommodations();
  }

  protected async loadAccommodations(): Promise<void> {
    this.lookupPending.set(true);
    try {
      this.accommodations.set(await this.lookups.accommodations());
      this.lookupError.set(null);
      this.scheduleQuote();
    } catch (error) {
      this.lookupError.set(toApiError(error).message);
    } finally {
      this.lookupPending.set(false);
    }
  }

  protected selectKind(kind: FormKind): void {
    if (this.kind() !== kind) {
      this.controls.kind.setValue(kind);
      this.fieldErrors.set({});
      this.error.set(null);
    }
  }

  /** Arrivée changée : le départ suit s'il n'est plus après. */
  protected checkInChanged(): void {
    const { checkIn, checkOut } = this.controls;
    if (/^\d{4}-\d{2}-\d{2}$/.test(checkIn.value) && checkOut.value <= checkIn.value) {
      checkOut.setValue(nextDay(checkIn.value));
    }
  }

  protected fieldError(field: FormField): string | null {
    return this.fieldErrors()[field] ?? null;
  }

  protected describedBy(field: FormField, hint?: string): string | null {
    const ids = [this.fieldError(field) ? `form-${field}-error` : null, hint ?? null].filter(
      Boolean,
    );
    return ids.length ? ids.join(' ') : null;
  }

  protected dismiss(): void {
    if (this.pending()) {
      return;
    }
    if (this.lifting()) {
      // Annuler la levée : retour au formulaire.
      this.lifting.set(false);
      this.error.set(null);
      return;
    }
    this.dismissed.emit();
  }

  protected startLift(): void {
    this.lifting.set(true);
    this.error.set(null);
    this.fieldErrors.set({});
  }

  protected async submit(): Promise<void> {
    if (this.pending()) {
      return;
    }
    if (this.lifting()) {
      await this.lift();
      return;
    }
    if (!this.accommodations()) {
      return;
    }
    const value = this.form.getRawValue();
    const batch = this.batch();
    const errors = {
      ...formErrors(value),
      ...(batch ? batchErrors(batch, value, this.today) : {}),
    };
    this.fieldErrors.set(errors);
    if (Object.keys(errors).length) {
      this.error.set('Certains champs sont à corriger.');
      this.focusFirstError(errors);
      return;
    }
    this.error.set(null);
    this.pending.set(true);
    try {
      this.saved.emit(await this.save(value));
    } catch (error) {
      this.showApiError(toApiError(error));
    } finally {
      this.pending.set(false);
    }
  }

  private async lift(): Promise<void> {
    const batch = this.batch();
    if (!batch) {
      return;
    }
    this.error.set(null);
    this.pending.set(true);
    try {
      await this.availability.removeBatch(batch.batchId);
      this.saved.emit({ kind: 'batchLifted', started: isStarted(batch) });
    } catch (error) {
      this.error.set(toApiError(error).message);
    } finally {
      this.pending.set(false);
    }
  }

  private async save(value: ReturnType<typeof this.form.getRawValue>): Promise<FormResult> {
    const batch = this.batch();
    if (batch) {
      const request = batchUpdateRequest(batch, value);
      if (!Object.keys(request).length) {
        return { kind: 'batchUpdated', changed: false };
      }
      await this.availability.updateBatch(batch.batchId, request);
      return { kind: 'batchUpdated', changed: true };
    }
    const reservation = this.reservation();
    if (reservation) {
      const request = updateRequest(reservation, value);
      if (!hasChanges(request)) {
        return { kind: 'updated', reservation: null, emailRequested: false };
      }
      return {
        kind: 'updated',
        reservation: await this.api.update(reservation.reference, request),
        emailRequested: request.sendEmail === true,
      };
    }
    if (value.kind === 'block') {
      const block = blockRequest(value);
      await this.api.blockMaintenance(block);
      const accommodation =
        this.choices().find((option) => option.id === block.accommodationId)?.nameFr ?? '';
      return { kind: 'blocked', accommodation, from: block.from, to: block.to };
    }
    return { kind: 'created', reservation: await this.api.create(createRequest(value)) };
  }

  private showApiError(error: ApiError): void {
    const fields: Partial<Record<FormField, string>> = {};
    for (const apiField of Object.keys(error.fields)) {
      const field = formFieldOf(apiField);
      const message = error.fieldMessage(apiField);
      if (field && message && !fields[field]) {
        fields[field] = message;
      }
    }
    this.fieldErrors.set(fields);
    if (error.code === 'NOT_ENOUGH_ROOMS' && error.conflicts.length) {
      const nights = conflictNights(error.conflicts, new Date().getUTCFullYear());
      this.error.set(`${error.message} Nuits complètes : ${nights}.`);
    } else {
      // Champs sans case dans la fenêtre (e-mail au client…) : nommés dans le message.
      this.error.set(refusalMessage(error, (field) => formFieldOf(field) !== null));
    }
    if (Object.keys(fields).length) {
      this.focusFirstError(fields);
    }
  }

  private focusFirstError(errors: Partial<Record<FormField, string>>): void {
    const first = FIELD_ORDER.find((field) => errors[field]);
    if (first) {
      queueMicrotask(() => document.getElementById(`form-${first}`)?.focus());
    }
  }

  /** Estimation : 400 ms après la dernière saisie ; une réponse dépassée est ignorée. */
  private scheduleQuote(): void {
    this.clearQuoteTimer();
    const sequence = ++this.quoteSequence;
    const value = this.form.getRawValue();
    if (value.kind !== 'reservation') {
      return;
    }
    const accommodation = this.accommodations()?.find(({ id }) => id === value.accommodationId);
    const extras = this.reservation()?.extras.map(({ code }) => code) ?? [];
    const request = quoteRequestOf(value, accommodation, extras);
    if (!request) {
      this.estimate.set({ state: value.amount.trim() ? 'manual' : 'api' });
      return;
    }
    this.estimate.set({ state: 'loading' });
    this.quoteTimer = setTimeout(() => {
      this.quoteTimer = null;
      this.api.quote(request).then(
        (quote) => {
          if (sequence === this.quoteSequence) {
            this.estimate.set(
              quote.amount === null ? { state: 'api' } : { state: 'amount', amount: quote.amount },
            );
          }
        },
        () => {
          if (sequence === this.quoteSequence) {
            this.estimate.set({ state: 'api' });
          }
        },
      );
    }, QUOTE_DELAY_MS);
  }

  private clearQuoteTimer(): void {
    if (this.quoteTimer !== null) {
      clearTimeout(this.quoteTimer);
      this.quoteTimer = null;
    }
  }
}
