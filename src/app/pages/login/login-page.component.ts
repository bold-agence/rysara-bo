import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Location } from '@angular/common';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { safeReturnUrl } from '../../core/auth/return-url';
import { SessionService } from '../../core/auth/session.service';
import { toApiError } from '../../core/http/api-error';
import { ToastService } from '../../core/ui/toast.service';
import { PasswordFieldComponent } from '../../shared/password-field/password-field.component';
import { isEmail } from '../../shared/validation/credentials';

/** Nouvelle transmise à la page de connexion par une autre page (état de navigation). */
export type LoginNotice = 'password-reset' | 'invitation-accepted';

const NOTICES: Record<LoginNotice, string> = {
  'password-reset': 'Mot de passe enregistré. Connectez-vous avec le nouveau.',
  'invitation-accepted': 'Compte activé. Connectez-vous pour commencer.',
};

const SIGN_OUT_TOASTS: Record<string, string> = {
  'signed-out': 'Déconnexion effectuée.',
  'signed-out-everywhere': 'Déconnexion effectuée sur tous vos appareils.',
};

/** Connexion, comme le template : e-mail, mot de passe, « Rester connecté ». */
@Component({
  selector: 'ry-login-page',
  imports: [ReactiveFormsModule, RouterLink, PasswordFieldComponent],
  templateUrl: './login-page.component.html',
  styleUrl: './login-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'fade auth-page' },
})
export class LoginPageComponent {
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly toast = inject(ToastService);

  protected readonly form = new FormGroup({
    email: new FormControl('', { nonNullable: true }),
    password: new FormControl('', { nonNullable: true }),
    rememberMe: new FormControl(false, { nonNullable: true }),
  });
  protected readonly error = signal<string | null>(null);
  protected readonly badField = signal<'email' | 'password' | null>(null);
  protected readonly pending = signal(false);
  protected readonly expired = signal(false);

  constructor() {
    this.form.valueChanges.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe(() => {
      this.error.set(null);
      this.badField.set(null);
    });
    this.readNavigationState(inject(Location).getState());
    this.readReason();
  }

  protected async submit(): Promise<void> {
    if (this.pending()) {
      return;
    }
    const { email, password, rememberMe } = this.form.getRawValue();
    if (!isEmail(email)) {
      this.fail('Adresse e-mail invalide.', 'email');
      return;
    }
    if (!password) {
      this.fail('Indiquez votre mot de passe.', 'password');
      return;
    }
    this.pending.set(true);
    try {
      await this.session.login(email.trim(), password, rememberMe);
      const returnUrl = safeReturnUrl(this.route.snapshot.queryParamMap.get('returnUrl'));
      await this.router.navigateByUrl(returnUrl);
    } catch (error) {
      const apiError = toApiError(error);
      this.fail(apiError.message, apiError.code === 'INVALID_CREDENTIALS' ? 'password' : null);
    } finally {
      this.pending.set(false);
    }
  }

  private fail(message: string, field: 'email' | 'password' | null): void {
    this.error.set(message);
    this.badField.set(field);
  }

  /** E-mail déjà connu (invitation acceptée) et nouvelle à annoncer, passés par l'autre page. */
  private readNavigationState(state: unknown): void {
    if (typeof state !== 'object' || state === null) {
      return;
    }
    const { email, notice } = state as Record<string, unknown>;
    if (typeof email === 'string') {
      this.form.controls.email.setValue(email, { emitEvent: false });
    }
    if (typeof notice === 'string' && Object.hasOwn(NOTICES, notice)) {
      this.toast.show(NOTICES[notice as LoginNotice]);
    }
  }

  /** Motif du retour à la connexion (`?reason=`), lu une fois puis retiré de l'adresse. */
  private readReason(): void {
    const reason = this.route.snapshot.queryParamMap.get('reason');
    if (!reason) {
      return;
    }
    if (reason === 'expired') {
      this.expired.set(true);
    } else if (Object.hasOwn(SIGN_OUT_TOASTS, reason)) {
      this.toast.show(SIGN_OUT_TOASTS[reason] ?? '');
    }
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { reason: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
}
