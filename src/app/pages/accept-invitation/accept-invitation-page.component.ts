import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthApi } from '../../core/auth/auth-api';
import { InvitationSummary } from '../../core/auth/session.model';
import { toApiError } from '../../core/http/api-error';
import { PasswordFieldComponent } from '../../shared/password-field/password-field.component';
import { PASSWORD_MIN_LENGTH, newPasswordError } from '../../shared/validation/credentials';
import { takeLinkToken } from '../../shared/validation/link-token';

/** État de la page : vérification du lien, formulaire, lien refusé, ou API injoignable. */
type InvitationState =
  | { kind: 'loading' }
  | { kind: 'ready'; invitation: InvitationSummary }
  | { kind: 'invalid' }
  | { kind: 'unreachable'; message: string };

/** Acceptation d'une invitation : la personne invitée choisit son mot de passe. */
@Component({
  selector: 'ry-accept-invitation-page',
  imports: [ReactiveFormsModule, RouterLink, PasswordFieldComponent],
  templateUrl: './accept-invitation-page.component.html',
  styleUrl: './accept-invitation-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'fade auth-page' },
})
export class AcceptInvitationPageComponent {
  private readonly api = inject(AuthApi);
  private readonly router = inject(Router);
  private readonly token = takeLinkToken();

  protected readonly minLength = PASSWORD_MIN_LENGTH;
  protected readonly state = signal<InvitationState>({ kind: 'loading' });
  protected readonly invitation = computed(() => {
    const state = this.state();
    return state.kind === 'ready' ? state.invitation : null;
  });
  protected readonly unreachable = computed(() => {
    const state = this.state();
    return state.kind === 'unreachable' ? state.message : null;
  });
  protected readonly form = new FormGroup({
    password: new FormControl('', { nonNullable: true }),
    confirmation: new FormControl('', { nonNullable: true }),
  });
  protected readonly error = signal<string | null>(null);
  protected readonly pending = signal(false);

  constructor() {
    this.form.valueChanges
      .pipe(takeUntilDestroyed(inject(DestroyRef)))
      .subscribe(() => this.error.set(null));
    void this.load();
  }

  protected async load(): Promise<void> {
    if (this.token === null) {
      this.state.set({ kind: 'invalid' });
      return;
    }
    this.state.set({ kind: 'loading' });
    try {
      this.state.set({ kind: 'ready', invitation: await this.api.getInvitation(this.token) });
    } catch (error) {
      const apiError = toApiError(error);
      this.state.set(
        apiError.status === 0 || apiError.status >= 500 || apiError.status === 429
          ? { kind: 'unreachable', message: apiError.message }
          : { kind: 'invalid' },
      );
    }
  }

  protected async submit(invitation: InvitationSummary): Promise<void> {
    if (this.pending() || this.token === null) {
      return;
    }
    const { password, confirmation } = this.form.getRawValue();
    const problem = newPasswordError(password, confirmation);
    if (problem) {
      this.error.set(problem);
      return;
    }
    this.pending.set(true);
    try {
      await this.api.acceptInvitation(this.token, password);
      await this.router.navigate(['/login'], {
        state: { email: invitation.email, notice: 'invitation-accepted' },
      });
    } catch (error) {
      const apiError = toApiError(error);
      if (apiError.code === 'INVALID_OR_EXPIRED_TOKEN') {
        this.state.set({ kind: 'invalid' });
      } else {
        this.error.set(apiError.fieldMessage('password') ?? apiError.message);
      }
    } finally {
      this.pending.set(false);
    }
  }
}
