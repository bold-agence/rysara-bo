import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthApi } from '../../core/auth/auth-api';
import { toApiError } from '../../core/http/api-error';
import { PasswordFieldComponent } from '../../shared/password-field/password-field.component';
import { PASSWORD_MIN_LENGTH, newPasswordError } from '../../shared/validation/credentials';
import { takeLinkToken } from '../../shared/validation/link-token';

/** Nouveau mot de passe, depuis le lien de l'e-mail « mot de passe oublié ». */
@Component({
  selector: 'ry-reset-password-page',
  imports: [ReactiveFormsModule, RouterLink, PasswordFieldComponent],
  templateUrl: './reset-password-page.component.html',
  styleUrl: './reset-password-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'fade auth-page' },
})
export class ResetPasswordPageComponent {
  private readonly api = inject(AuthApi);
  private readonly router = inject(Router);
  private readonly token = takeLinkToken();

  protected readonly minLength = PASSWORD_MIN_LENGTH;
  protected readonly form = new FormGroup({
    password: new FormControl('', { nonNullable: true }),
    confirmation: new FormControl('', { nonNullable: true }),
  });
  protected readonly error = signal<string | null>(null);
  protected readonly pending = signal(false);
  /** Lien absent, expiré ou déjà utilisé. */
  protected readonly invalidLink = signal(this.token === null);

  constructor() {
    this.form.valueChanges
      .pipe(takeUntilDestroyed(inject(DestroyRef)))
      .subscribe(() => this.error.set(null));
  }

  protected async submit(): Promise<void> {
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
      await this.api.resetPassword(this.token, password);
      await this.router.navigate(['/login'], { state: { notice: 'password-reset' } });
    } catch (error) {
      const apiError = toApiError(error);
      if (apiError.code === 'INVALID_OR_EXPIRED_TOKEN') {
        this.invalidLink.set(true);
      } else {
        this.error.set(apiError.fieldMessage('password') ?? apiError.message);
      }
    } finally {
      this.pending.set(false);
    }
  }
}
