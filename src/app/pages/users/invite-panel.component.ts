import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { SessionService } from '../../core/auth/session.service';
import { toApiError } from '../../core/http/api-error';
import {
  PermissionCatalog,
  PermissionChange,
  applyChange,
} from '../../core/users/permission-catalog';
import { PermissionActor, permissionsToSend } from '../../core/users/permission-rules';
import { UsersApi } from '../../core/users/users-api';
import { ToastService } from '../../core/ui/toast.service';
import { PermissionPickerComponent } from '../../shared/permission-picker/permission-picker.component';
import { InvitationField, invitationErrors } from './invitation-form';

/** Ordre des champs, pour placer le focus sur le premier champ à corriger. */
const FIELDS: readonly InvitationField[] = ['firstName', 'lastName', 'email', 'phone'];

/**
 * Encart noir « Inviter une personne » : prénom, nom, e-mail, téléphone facultatif, et les cases
 * des permissions (catalogue de l'API). Sans catalogue (API injoignable), une erreur s'affiche à
 * la place des cases, avec « Réessayer ».
 */
@Component({
  selector: 'ry-invite-panel',
  imports: [ReactiveFormsModule, PermissionPickerComponent],
  templateUrl: './invite-panel.component.html',
  styleUrl: './invite-panel.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InvitePanelComponent {
  private readonly api = inject(UsersApi);
  private readonly session = inject(SessionService);
  private readonly toast = inject(ToastService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** Catalogue des permissions, ou null s'il n'a pas pu être chargé. */
  readonly catalog = input.required<PermissionCatalog | null>();
  readonly catalogError = input<string | null>(null);
  readonly catalogPending = input(false);

  readonly retryCatalog = output<void>();
  /** Invitation envoyée : la liste doit être rechargée. */
  readonly invited = output<void>();

  protected readonly form = new FormGroup({
    firstName: new FormControl('', { nonNullable: true }),
    lastName: new FormControl('', { nonNullable: true }),
    email: new FormControl('', { nonNullable: true }),
    phone: new FormControl('', { nonNullable: true }),
  });
  protected readonly chosen = signal<ReadonlySet<string>>(new Set());
  protected readonly fieldErrors = signal<Partial<Record<InvitationField, string>>>({});
  protected readonly error = signal<string | null>(null);
  protected readonly pending = signal(false);

  protected readonly actor = computed<PermissionActor>(() => {
    const user = this.session.user();
    return { isSuperadmin: user?.isSuperadmin ?? false, permissions: user?.permissions ?? [] };
  });

  /** Cases affichées : seules celles que l'acteur peut donner peuvent être cochées. */
  protected readonly selection = computed<ReadonlySet<string>>(
    () => new Set(permissionsToSend(this.actor(), [], this.chosen())),
  );

  constructor() {
    this.form.valueChanges.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe(() => {
      if (Object.keys(this.fieldErrors()).length || this.error()) {
        this.fieldErrors.set({});
        this.error.set(null);
      }
    });
  }

  protected change(change: PermissionChange): void {
    this.chosen.update((chosen) => applyChange(chosen, change));
  }

  protected describedBy(field: InvitationField, help?: string): string | null {
    return this.fieldErrors()[field] ? `invite-${field}-error` : (help ?? null);
  }

  protected async submit(): Promise<void> {
    if (this.pending()) {
      return;
    }
    const catalog = this.catalog();
    if (!catalog) {
      this.error.set('Les permissions ne sont pas chargées : réessayez avant d’inviter.');
      return;
    }
    const value = this.form.getRawValue();
    const errors = invitationErrors(value);
    if (Object.keys(errors).length) {
      this.showErrors(errors);
      return;
    }
    const email = value.email.trim();
    const phone = value.phone.trim();
    this.pending.set(true);
    try {
      await this.api.invite({
        firstName: value.firstName.trim(),
        lastName: value.lastName.trim(),
        email,
        ...(phone ? { phone } : {}),
        permissions: permissionsToSend(this.actor(), [], this.chosen()),
      });
      this.form.reset();
      this.chosen.set(new Set());
      this.toast.show(`Invitation envoyée à ${email}`);
      this.invited.emit();
    } catch (error) {
      const apiError = toApiError(error);
      const fields: Partial<Record<InvitationField, string>> = {};
      for (const field of FIELDS) {
        const message = apiError.fieldMessage(field);
        if (message) {
          fields[field] = message;
        }
      }
      if (apiError.code === 'EMAIL_ALREADY_USED') {
        fields.email = apiError.message;
      }
      this.showErrors(fields, apiError.message);
    } finally {
      this.pending.set(false);
    }
  }

  /** Erreurs sous les champs, message général, focus sur le premier champ à corriger. */
  private showErrors(fields: Partial<Record<InvitationField, string>>, general?: string): void {
    this.fieldErrors.set(fields);
    const first = FIELDS.find((field) => fields[field]);
    this.error.set(first ? 'Certains champs sont à corriger.' : (general ?? null));
    if (first) {
      queueMicrotask(() =>
        this.host.nativeElement.querySelector<HTMLInputElement>(`#invite-${first}`)?.focus(),
      );
    }
  }
}
