import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Location } from '@angular/common';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthApi } from '../../core/auth/auth-api';
import { toApiError } from '../../core/http/api-error';
import { isEmail } from '../../shared/validation/credentials';

/**
 * Mot de passe oublié : envoie le lien de réinitialisation. L'API répond de la même façon que
 * l'adresse ait un compte ou non : la page aussi (on ne dit pas qui a un compte).
 */
@Component({
  selector: 'ry-forgot-password-page',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './forgot-password-page.component.html',
  styleUrl: './forgot-password-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'fade auth-page' },
})
export class ForgotPasswordPageComponent {
  private readonly api = inject(AuthApi);

  // Un FormGroup (et non un champ seul) : [formGroup] sur le <form> intercepte l'envoi (ngSubmit) ;
  // sans lui, le navigateur enverrait le formulaire et rechargerait la page.
  protected readonly form = new FormGroup({ email: new FormControl('', { nonNullable: true }) });
  private readonly email = this.form.controls.email;
  protected readonly error = signal<string | null>(null);
  protected readonly pending = signal(false);
  /** Adresse à laquelle le lien vient de partir. */
  protected readonly sentTo = signal<string | null>(null);

  constructor() {
    const state = inject(Location).getState() as Record<string, unknown> | null;
    if (typeof state?.['email'] === 'string') {
      this.email.setValue(state['email']);
    }
    this.email.valueChanges
      .pipe(takeUntilDestroyed(inject(DestroyRef)))
      .subscribe(() => this.error.set(null));
  }

  protected async submit(): Promise<void> {
    if (this.pending()) {
      return;
    }
    const email = this.email.value.trim();
    if (!isEmail(email)) {
      this.error.set('Adresse e-mail invalide.');
      return;
    }
    this.pending.set(true);
    try {
      await this.api.forgotPassword(email);
      this.sentTo.set(email);
    } catch (error) {
      this.error.set(toApiError(error).message);
    } finally {
      this.pending.set(false);
    }
  }
}
