import {
  AnimationCallbackEvent,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import {
  BILLING_OPTIONS,
  EXTRA_LIMITS,
  ExtraForm,
  createExtraRequest,
  emptyExtraForm,
  toExtraForm,
  updateExtraRequest,
  validateExtraForm,
} from '../../core/extras/extra-form';
import { ExtrasApi } from '../../core/extras/extras-api';
import { AdminExtra, BillingMode } from '../../core/extras/extras.model';
import { toApiError } from '../../core/http/api-error';
import { fieldErrorMessage } from '../../core/http/error-messages';
import { ConfirmDialogComponent } from '../../shared/confirm-dialog/confirm-dialog.component';
import { waitForDialogExit } from '../../shared/confirm-dialog/dialog-exit';

/** Résultat de la fenêtre : service créé ou modifié (renvoyé par l'API). */
export interface ExtraSaved {
  readonly extra: AdminExtra;
  readonly created: boolean;
}

/**
 * Fenêtre « Ajouter un service » / « Modifier le service » du template : noms et précisions en
 * français et en anglais, prix, facturation, « Sur demande » (le prix est alors grisé et vidé).
 * Mêmes règles que l'API avant l'envoi ; les erreurs de l'API s'affichent sous le bon champ.
 * À la modification, seuls les champs changés partent.
 */
@Component({
  selector: 'ry-extra-form-dialog',
  imports: [ConfirmDialogComponent],
  templateUrl: './extra-form-dialog.component.html',
  styleUrl: './extra-form-dialog.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Retirée par le parent : le fondu de fermeture de la fenêtre va à son terme.
  host: { '(animate.leave)': 'leave($event)' },
})
export class ExtraFormDialogComponent {
  protected leave(event: AnimationCallbackEvent): void {
    waitForDialogExit(event);
  }

  private readonly api = inject(ExtrasApi);

  /** Service à modifier ; null : ajout. */
  readonly extra = input<AdminExtra | null>(null);

  readonly saved = output<ExtraSaved>();
  readonly closed = output<void>();

  protected readonly form = signal<ExtraForm>(emptyExtraForm());
  protected readonly errors = signal<Readonly<Record<string, string>>>({});
  protected readonly error = signal<string | null>(null);
  protected readonly pending = signal(false);

  protected readonly billingOptions = BILLING_OPTIONS;
  protected readonly limits = EXTRA_LIMITS;
  protected readonly editing = computed(() => this.extra() !== null);

  constructor() {
    effect(() => {
      const extra = this.extra();
      untracked(() => this.form.set(extra ? toExtraForm(extra) : emptyExtraForm()));
    });
  }

  protected fieldError(field: string): string | null {
    const code = this.errors()[field];
    return code ? fieldErrorMessage(code) : null;
  }

  protected setText(field: 'nameFr' | 'nameEn' | 'descriptionFr' | 'descriptionEn', event: Event) {
    const value = (event.target as HTMLInputElement).value;
    this.form.update((form) => ({ ...form, [field]: value }));
  }

  protected setPrice(event: Event): void {
    const input = event.target as HTMLInputElement;
    const value = input.value.replace(/\D/g, '');
    input.value = value;
    this.form.update((form) => ({ ...form, price: value }));
  }

  protected setBilling(event: Event): void {
    const billing = (event.target as HTMLSelectElement).value as BillingMode;
    this.form.update((form) => ({ ...form, billing }));
  }

  protected setOnRequest(event: Event): void {
    const onRequest = (event.target as HTMLInputElement).checked;
    this.form.update((form) => ({ ...form, onRequest, price: onRequest ? '' : form.price }));
    this.errors.update((errors) =>
      Object.fromEntries(Object.entries(errors).filter(([field]) => field !== 'price')),
    );
  }

  protected close(): void {
    if (!this.pending()) {
      this.closed.emit();
    }
  }

  protected async submit(): Promise<void> {
    if (this.pending()) {
      return;
    }
    const form = this.form();
    const errors = validateExtraForm(form);
    this.errors.set(errors);
    this.error.set(null);
    if (Object.keys(errors).length) {
      return;
    }
    const extra = this.extra();
    const request = extra ? updateExtraRequest(extra, form) : null;
    if (extra && !request) {
      this.closed.emit();
      return;
    }
    this.pending.set(true);
    try {
      const result =
        extra && request
          ? await this.api.update(extra.id, request)
          : await this.api.create(createExtraRequest(form));
      this.saved.emit({ extra: result, created: !extra });
    } catch (failure) {
      const apiError = toApiError(failure);
      this.errors.set(apiError.fields);
      this.error.set(
        Object.keys(apiError.fields).length ? 'Vérifiez les champs signalés.' : apiError.message,
      );
    } finally {
      this.pending.set(false);
    }
  }
}
