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
import { PERMISSIONS } from '../../core/auth/permissions';
import { SessionService } from '../../core/auth/session.service';
import { toApiError } from '../../core/http/api-error';
import { ToastService } from '../../core/ui/toast.service';
import { PageHeaderComponent } from '../../shared/page-header/page-header.component';
import { PasswordFieldComponent } from '../../shared/password-field/password-field.component';
import { PASSWORD_MIN_LENGTH, newPasswordError } from '../../shared/validation/credentials';

/**
 * Mon compte : profil et accès (lecture seule), changement du mot de passe, et
 * « Me déconnecter de partout ».
 */
@Component({
  selector: 'ry-account-page',
  imports: [ReactiveFormsModule, PageHeaderComponent, PasswordFieldComponent],
  templateUrl: './account-page.component.html',
  styleUrl: './account-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'fade page' },
})
export class AccountPageComponent {
  protected readonly session = inject(SessionService);
  private readonly toast = inject(ToastService);

  protected readonly minLength = PASSWORD_MIN_LENGTH;
  /** Accès de la personne, dans l'ordre du catalogue. */
  protected readonly access = computed(() => {
    const owned = new Set(this.session.user()?.permissions ?? []);
    return PERMISSIONS.filter((permission) => owned.has(permission.code));
  });
  protected readonly role = computed(() => {
    if (this.session.isSuperadmin()) {
      return 'Superadmin';
    }
    const count = this.access().length;
    return `Utilisateur · ${count} ${count > 1 ? 'permissions' : 'permission'}`;
  });

  protected readonly passwordForm = new FormGroup({
    current: new FormControl('', { nonNullable: true }),
    password: new FormControl('', { nonNullable: true }),
    confirmation: new FormControl('', { nonNullable: true }),
  });
  protected readonly passwordError = signal<string | null>(null);
  protected readonly passwordPending = signal(false);

  protected readonly confirmingLogout = signal(false);
  protected readonly logoutPending = signal(false);
  protected readonly logoutError = signal<string | null>(null);

  constructor() {
    this.passwordForm.valueChanges
      .pipe(takeUntilDestroyed(inject(DestroyRef)))
      .subscribe(() => this.passwordError.set(null));
    // Profil à jour (permissions changées depuis la connexion, par exemple).
    void this.session.reloadProfile().catch(() => null);
  }

  protected async changePassword(): Promise<void> {
    if (this.passwordPending()) {
      return;
    }
    const { current, password, confirmation } = this.passwordForm.getRawValue();
    if (!current) {
      this.passwordError.set('Indiquez votre mot de passe actuel.');
      return;
    }
    const problem = newPasswordError(password, confirmation);
    if (problem) {
      this.passwordError.set(problem);
      return;
    }
    this.passwordPending.set(true);
    try {
      await this.session.changePassword(current, password);
      this.passwordForm.reset();
      this.toast.show('Mot de passe modifié. Vos autres appareils sont déconnectés.');
    } catch (error) {
      const apiError = toApiError(error);
      this.passwordError.set(apiError.fieldMessage('newPassword') ?? apiError.message);
    } finally {
      this.passwordPending.set(false);
    }
  }

  protected askLogoutEverywhere(): void {
    this.logoutError.set(null);
    this.confirmingLogout.set(true);
  }

  protected cancelLogoutEverywhere(): void {
    this.confirmingLogout.set(false);
  }

  protected async logoutEverywhere(): Promise<void> {
    if (this.logoutPending()) {
      return;
    }
    this.logoutPending.set(true);
    try {
      await this.session.logoutEverywhere();
    } catch (error) {
      this.logoutError.set(toApiError(error).message);
    } finally {
      this.logoutPending.set(false);
    }
  }
}
