import {
  AnimationCallbackEvent,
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
import { UnitCategory, agree, unitNoun, unitsLabel } from '../../core/accommodations/units';
import { AvailabilityApi } from '../../core/availability/availability-api';
import { BatchDetail } from '../../core/availability/availability.model';
import { ApiError, toApiError } from '../../core/http/api-error';
import {
  MAINTENANCE_REASONS,
  MANUAL_SOURCES,
  SOURCE_LABELS,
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
  ReservationFormValue,
  amountText,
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
  limitErrors,
  nextDay,
  numberChoices,
  quoteRequestOf,
  reservationForm,
  stayLimits,
  todayInDakar,
  updateRequest,
} from './reservation-form';
import { waitForDialogExit } from '../confirm-dialog/dialog-exit';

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

/** Attente après la dernière saisie avant de demander le devis (choix validé). */
export const QUOTE_DELAY_MS = 400;

/** Ce qui change le devis : hébergement, dates, chambres, personnes. */
function quoteKey(value: ReservationFormValue): string {
  return [
    value.accommodationId,
    value.checkIn,
    value.checkOut,
    value.roomCount,
    value.adults,
    value.children,
  ].join('|');
}

/**
 * Fenêtre de saisie, comme celle du template : « Nouvelle réservation » ou « Rendre
 * indisponible » (une seule des deux, selon le bouton qui l'ouvre : `preset.kind`), « Modifier la
 * réservation », « Modifier l'indisponibilité » :
 * - hébergements de `GET /admin/accommodations/options` : à la saisie, seulement ceux en ligne ;
 *   à la modification, aussi l'hébergement actuel s'il est hors ligne ; chambres de 1 au stock de
 *   l'hébergement (avant le choix : au plus grand stock de la liste), adultes et enfants jusqu'à
 *   sa capacité (par chambre × chambres) ;
 * - montant : le champ montre le devis de l'API, redemandé 400 ms après un changement
 *   d'hébergement, de dates, de chambres ou de personnes. Laissé tel quel, aucun montant n'est
 *   envoyé (l'API le fixe à l'enregistrement) ; tapé à la main, ce montant est envoyé ; vidé, le
 *   devis revient ;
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
  // Retirée par le parent : le fondu de fermeture de la fenêtre va à son terme.
  host: { '(animate.leave)': 'leave($event)' },
})
export class ReservationFormDialogComponent implements OnInit {
  protected leave(event: AnimationCallbackEvent): void {
    waitForDialogExit(event);
  }

  private readonly api = inject(ReservationsApi);
  private readonly availability = inject(AvailabilityApi);
  private readonly lookups = inject(ReservationLookupsService);

  /** Réservation à modifier ; absente : nouvelle saisie. */
  readonly reservation = input<ReservationDetail | null>(null);
  /** Saisie (`kind` : réservation ou indisponibilité), hébergement et dates à l'ouverture. */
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
  /** Montant tapé à la main (envoyé) ; sinon le champ montre le devis (rien n'est envoyé). */
  protected readonly amountManual = signal(false);
  protected readonly quoteLoading = signal(false);
  protected readonly amountPlaceholder = computed(() =>
    this.quoteLoading() ? 'Calcul en cours…' : "Calculé par l'API",
  );

  protected readonly sources = MANUAL_SOURCES.map((value) => ({
    value,
    label: SOURCE_LABELS[value],
  }));
  protected readonly reasons = MAINTENANCE_REASONS;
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

  /** Hébergement choisi (le premier d'une indisponibilité sur plusieurs : le plus petit stock). */
  private readonly selected = computed(() => {
    this.value();
    const options = this.accommodations() ?? [];
    const batch = this.batch();
    if (batch && batch.accommodations.length > 1) {
      const ids = batch.accommodations.map(({ id }) => id);
      return options.filter(({ id }) => ids.includes(id)).sort((a, b) => a.stock - b.stock)[0];
    }
    return options.find(({ id }) => id === this.controls.accommodationId.value);
  });
  /**
   * Chambre ou studio, pour les libellés du nombre (« Chambres », « Studios concernés ») : celle
   * de l'hébergement choisi, sinon celle de la réservation modifiée ; plusieurs hébergements d'une
   * indisponibilité : studios s'ils le sont tous ; rien de choisi : chambres.
   */
  protected readonly unitCategory = computed((): UnitCategory => {
    const options = this.accommodations() ?? [];
    const batch = this.batch();
    if (batch && batch.accommodations.length > 1) {
      const ids = batch.accommodations.map(({ id }) => id);
      const chosen = options.filter(({ id }) => ids.includes(id));
      return chosen.length && chosen.every(({ category }) => category === 'STUDIO')
        ? 'STUDIO'
        : 'ROOM';
    }
    const selected = this.selected();
    const reservation = this.reservation();
    if (selected?.category) {
      return selected.category;
    }
    return selected && reservation?.accommodation.id === selected.id
      ? reservation.accommodation.category
      : null;
  });
  /** « Chambres », « Studios ». */
  protected readonly roomsLabel = computed(() => unitsLabel(this.unitCategory()));
  /** « Nombre de chambres concernées », « Nombre de studios concernés ». */
  protected readonly blockRoomsLabel = computed(() => {
    const category = this.unitCategory();
    return `Nombre de ${unitNoun(category, 2)} ${agree('concerned', category, 2)}`;
  });
  protected readonly limits = computed(() => {
    this.value();
    return stayLimits(this.selected(), this.controls.roomCount.value, this.accommodations() ?? []);
  });
  protected readonly roomChoices = computed(() =>
    numberChoices(1, this.limits().rooms, this.controls.roomCount.value),
  );
  protected readonly adultChoices = computed(() =>
    numberChoices(1, this.limits().adults, this.controls.adults.value),
  );
  protected readonly childChoices = computed(() =>
    numberChoices(0, this.limits().children, this.controls.children.value),
  );

  private quoteTimer: ReturnType<typeof setTimeout> | null = null;
  private quoteSequence = 0;
  /** Modification : devis seulement après un changement de ce qui le fait varier. */
  private initialQuoteKey: string | null = null;
  private lastQuoteKey: string | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.clearQuoteTimer());
    this.form.valueChanges.subscribe(() => {
      this.clampToLimits();
      this.scheduleQuote();
    });
  }

  ngOnInit(): void {
    const reservation = this.reservation();
    const batch = this.batch();
    const preset = this.preset();
    if (reservation) {
      this.form.patchValue(formValueOf(reservation), { emitEvent: false });
      this.amountManual.set(reservation.amountIsManual && reservation.amount !== null);
      if (!reservation.amountIsManual && reservation.amount !== null) {
        this.controls.amount.setValue(amountText(reservation.amount), { emitEvent: false });
      }
      this.initialQuoteKey = quoteKey(this.form.getRawValue());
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
      this.controls.kind.setValue(preset.kind);
    } else {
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
      this.clampToLimits();
      this.scheduleQuote();
    } catch (error) {
      this.lookupError.set(toApiError(error).message);
    } finally {
      this.lookupPending.set(false);
    }
  }

  /** Montant tapé : il devient celui envoyé ; vidé, le devis de l'API revient. */
  protected amountInput(text: string): void {
    const manual = text.trim() !== '';
    this.amountManual.set(manual);
    if (!manual) {
      this.lastQuoteKey = null;
      this.scheduleQuote();
    }
  }

  /** Hébergement ou chambres changés : chambres et personnes ramenées aux plafonds. */
  private clampToLimits(): void {
    // Plafonds connus seulement avec la liste des hébergements (rappelé à son arrivée).
    if (this.isEdit() || this.batchStarted() || this.accommodations() === null) {
      return;
    }
    const limits = stayLimits(
      this.selected(),
      this.controls.roomCount.value,
      this.accommodations() ?? [],
    );
    const { roomCount, adults, children } = this.controls;
    if (roomCount.value > limits.rooms) {
      roomCount.setValue(limits.rooms);
    } else if (adults.value > limits.adults) {
      adults.setValue(limits.adults);
    } else if (children.value > limits.children) {
      children.setValue(limits.children);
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
    const value = this.valueToSend();
    const batch = this.batch();
    const isNew = !this.isEdit() && !batch;
    const errors = {
      ...formErrors(value),
      ...(isNew ? limitErrors(value, this.limits(), this.unitCategory()) : {}),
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

  /** Valeurs envoyées : le montant seulement s'il a été tapé à la main. */
  private valueToSend(): ReservationFormValue {
    const value = this.form.getRawValue();
    return this.amountManual() ? value : { ...value, amount: '' };
  }

  private async save(value: ReservationFormValue): Promise<FormResult> {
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

  /**
   * Devis : 400 ms après un changement de ce qui le fait varier ; une réponse dépassée est
   * ignorée. Le champ montre le montant du devis tant qu'il n'est pas tapé à la main ; sans devis
   * possible (hébergement hors ligne, dates incomplètes), il reste vide : « Calculé par l'API ».
   */
  private scheduleQuote(): void {
    const value = this.form.getRawValue();
    if (value.kind !== 'reservation' || this.amountManual() || !this.accommodations()) {
      this.clearQuoteTimer();
      this.quoteLoading.set(false);
      return;
    }
    const key = quoteKey(value);
    if (key === this.lastQuoteKey || key === this.initialQuoteKey) {
      return;
    }
    this.initialQuoteKey = null;
    this.lastQuoteKey = key;
    this.clearQuoteTimer();
    const sequence = ++this.quoteSequence;
    const accommodation = this.accommodations()?.find(({ id }) => id === value.accommodationId);
    const extras = this.reservation()?.extras.map(({ code }) => code) ?? [];
    const request = quoteRequestOf({ ...value, amount: '' }, accommodation, extras);
    if (!request) {
      this.quoteLoading.set(false);
      this.showQuote(null);
      return;
    }
    this.quoteLoading.set(true);
    this.quoteTimer = setTimeout(() => {
      this.quoteTimer = null;
      this.api.quote(request).then(
        (quote) => {
          if (sequence === this.quoteSequence) {
            this.quoteLoading.set(false);
            this.showQuote(quote.amount);
          }
        },
        () => {
          if (sequence === this.quoteSequence) {
            this.quoteLoading.set(false);
            this.showQuote(null);
          }
        },
      );
    }, QUOTE_DELAY_MS);
  }

  /** Montant du devis dans le champ (sans événement : ce n'est pas une saisie). */
  private showQuote(amount: number | null): void {
    if (!this.amountManual()) {
      this.controls.amount.setValue(amount === null ? '' : amountText(amount), {
        emitEvent: false,
      });
    }
  }

  private clearQuoteTimer(): void {
    if (this.quoteTimer !== null) {
      clearTimeout(this.quoteTimer);
      this.quoteTimer = null;
    }
  }
}
