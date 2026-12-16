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
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { SessionService } from '../../core/auth/session.service';
import { ApiError, toApiError } from '../../core/http/api-error';
import { ToastService } from '../../core/ui/toast.service';
import {
  PermissionCatalog,
  PermissionChange,
  applyChange,
} from '../../core/users/permission-catalog';
import { PermissionCatalogService } from '../../core/users/permission-catalog.service';
import {
  PermissionActor,
  permissionsToSend,
  samePermissions,
} from '../../core/users/permission-rules';
import {
  STATUS_LABELS,
  dateTime,
  fullName,
  roleLabel,
  statusDetail,
} from '../../core/users/user-labels';
import { UsersApi } from '../../core/users/users-api';
import { UserSummary } from '../../core/users/users.model';
import { ConfirmDialogComponent } from '../../shared/confirm-dialog/confirm-dialog.component';
import { PageHeaderComponent } from '../../shared/page-header/page-header.component';
import { PasswordFieldComponent } from '../../shared/password-field/password-field.component';
import { PermissionPickerComponent } from '../../shared/permission-picker/permission-picker.component';
import { FadeInDirective } from '../../shared/motion/fade-in.directive';
import { DetailSkeletonComponent } from '../../shared/skeleton/detail-skeleton.component';

/** Action confirmée dans une fenêtre. */
type DialogKind = 'disable' | 'enable' | 'delete' | 'transfer';

/** Pourquoi la fiche est en lecture seule (canManage faux). */
type ReadOnlyReason = 'self' | 'superadmin' | 'manager';

/** Erreurs qui laissent la fenêtre ouverte : on peut corriger et réessayer. */
const RETRYABLE = new Set<ApiError['code']>([
  'INVALID_CURRENT_PASSWORD',
  'TOO_MANY_REQUESTS',
  'NETWORK_ERROR',
  'INTERNAL_ERROR',
  'EMAIL_DELIVERY_FAILED',
  'UNKNOWN_ERROR',
]);

/**
 * Fiche d'une personne de l'équipe : profil, permissions (cases grisées selon les droits de
 * l'acteur), et actions sur le compte (renvoyer l'invitation, désactiver ou réactiver, supprimer,
 * transférer le rôle de superadmin), chacune confirmée dans une fenêtre sauf le renvoi.
 *
 * Les actions et les cases ne s'affichent que si l'API dit `canManage` ; sinon la fiche est en
 * lecture seule, avec la raison. Quand l'API refuse quand même (droits changés entre-temps), le
 * message traduit s'affiche et la fiche et le profil de l'acteur sont rechargés.
 */
@Component({
  selector: 'ry-user-detail-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    PageHeaderComponent,
    PermissionPickerComponent,
    ConfirmDialogComponent,
    PasswordFieldComponent,
    FadeInDirective,
    DetailSkeletonComponent,
  ],
  templateUrl: './user-detail-page.component.html',
  styleUrl: './user-detail-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'page' },
})
export class UserDetailPageComponent {
  private readonly api = inject(UsersApi);
  private readonly catalogs = inject(PermissionCatalogService);
  private readonly session = inject(SessionService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  /** Identifiant de l'adresse (`/users/:id`). */
  readonly id = input.required<string>();

  protected readonly ready = signal(false);
  protected readonly user = signal<UserSummary | null>(null);
  protected readonly loadError = signal<string | null>(null);
  protected readonly notFound = signal(false);
  protected readonly catalog = signal<PermissionCatalog | null>(null);
  protected readonly catalogError = signal<string | null>(null);
  protected readonly catalogPending = signal(false);

  protected readonly draft = signal<ReadonlySet<string>>(new Set());
  protected readonly saving = signal(false);
  protected readonly saveError = signal<string | null>(null);

  protected readonly dialog = signal<DialogKind | null>(null);
  protected readonly dialogPending = signal(false);
  protected readonly dialogError = signal<string | null>(null);
  protected readonly resending = signal(false);
  protected readonly panelError = signal<string | null>(null);
  protected readonly transferForm = new FormGroup({
    password: new FormControl('', { nonNullable: true }),
  });

  protected readonly statusLabels = STATUS_LABELS;

  protected readonly actor = computed<PermissionActor>(() => {
    const me = this.session.user();
    return { isSuperadmin: me?.isSuperadmin ?? false, permissions: me?.permissions ?? [] };
  });
  protected readonly name = computed(() => {
    const user = this.user();
    return user ? fullName(user) : '';
  });
  protected readonly role = computed(() => {
    const user = this.user();
    return user ? roleLabel(user) : '';
  });
  /** Fin de l'invitation (la dernière connexion a sa propre ligne). */
  protected readonly statusDetail = computed(() => {
    const user = this.user();
    return user?.status === 'INVITED' ? statusDetail(user) : null;
  });
  protected readonly lastLogin = computed(() => {
    const at = this.user()?.lastLoginAt;
    return at ? dateTime(at) : 'Aucune connexion';
  });
  protected readonly createdAt = computed(() => {
    const at = this.user()?.createdAt;
    return at ? dateTime(at) : '';
  });

  protected readonly canManage = computed(() => this.user()?.canManage === true);
  protected readonly readOnlyReason = computed<ReadOnlyReason | null>(() => {
    const user = this.user();
    if (!user || user.canManage) {
      return null;
    }
    if (user.id === this.session.user()?.id) {
      return 'self';
    }
    return user.isSuperadmin ? 'superadmin' : 'manager';
  });
  /** Transfert : le superadmin seul, vers une autre personne au compte actif. */
  protected readonly canTransfer = computed(() => {
    const user = this.user();
    return (
      this.canManage() &&
      this.session.isSuperadmin() &&
      user?.status === 'ACTIVE' &&
      !user.isSuperadmin
    );
  });

  protected readonly groups = computed(() => this.catalog()?.groups ?? []);

  /** Permissions de la personne, par module, pour la lecture seule. */
  protected readonly ownedGroups = computed(() => {
    const owned = new Set<string>(this.user()?.permissions ?? []);
    return this.groups()
      .map((group) => ({
        ...group,
        permissions: group.permissions.filter((permission) => owned.has(permission.code)),
      }))
      .filter((group) => group.permissions.length);
  });

  protected readonly toSend = computed(() =>
    permissionsToSend(this.actor(), this.user()?.permissions ?? [], this.draft()),
  );
  /** Cases affichées : l'état réel pour les cases grisées, le choix de l'acteur pour les autres. */
  protected readonly selection = computed<ReadonlySet<string>>(() => new Set(this.toSend()));
  protected readonly dirty = computed(
    () => !samePermissions(this.toSend(), this.user()?.permissions ?? []),
  );

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.load(id));
    });
  }

  protected async load(rawId: string): Promise<void> {
    this.ready.set(false);
    const id = /^\d{1,9}$/.test(rawId) ? Number(rawId) : null;
    const [user] = await Promise.allSettled([
      id === null ? Promise.reject(new ApiError(404, 'USER_NOT_FOUND')) : this.api.get(id),
      this.loadCatalog(),
    ]);
    if (user.status === 'fulfilled') {
      this.setUser(user.value);
    } else {
      this.showLoadError(toApiError(user.reason));
    }
    this.ready.set(true);
  }

  protected async loadCatalog(): Promise<void> {
    this.catalogPending.set(true);
    try {
      this.catalog.set(await this.catalogs.load());
      this.catalogError.set(null);
    } catch (error) {
      this.catalogError.set(toApiError(error).message);
    } finally {
      this.catalogPending.set(false);
    }
  }

  protected async reload(): Promise<void> {
    const user = this.user();
    if (!user) {
      return;
    }
    try {
      this.setUser(await this.api.get(user.id));
    } catch (error) {
      this.showLoadError(toApiError(error));
    }
  }

  protected change(change: PermissionChange): void {
    this.draft.update((draft) => applyChange(draft, change));
  }

  protected resetDraft(): void {
    this.draft.set(new Set(this.user()?.permissions ?? []));
    this.saveError.set(null);
  }

  protected async savePermissions(): Promise<void> {
    const user = this.user();
    if (!user || this.saving() || !this.dirty()) {
      return;
    }
    this.saving.set(true);
    this.saveError.set(null);
    try {
      this.setUser(await this.api.updatePermissions(user.id, this.toSend()));
      this.toast.show('Permissions enregistrées');
    } catch (error) {
      const apiError = toApiError(error);
      this.saveError.set(apiError.message);
      await this.afterRefusal(apiError);
    } finally {
      this.saving.set(false);
    }
  }

  protected async resendInvitation(): Promise<void> {
    const user = this.user();
    if (!user || this.resending()) {
      return;
    }
    this.resending.set(true);
    this.panelError.set(null);
    try {
      await this.api.resendInvitation(user.id);
      this.toast.show(`Invitation renvoyée à ${user.email}`);
      await this.reload();
    } catch (error) {
      const apiError = toApiError(error);
      this.panelError.set(apiError.message);
      await this.afterRefusal(apiError);
    } finally {
      this.resending.set(false);
    }
  }

  protected openDialog(kind: DialogKind): void {
    this.panelError.set(null);
    this.dialogError.set(null);
    this.transferForm.reset();
    this.dialog.set(kind);
  }

  protected closeDialog(): void {
    if (!this.dialogPending()) {
      this.dialog.set(null);
      this.dialogError.set(null);
      this.transferForm.reset();
    }
  }

  protected async confirm(kind: DialogKind): Promise<void> {
    const user = this.user();
    if (!user || this.dialogPending()) {
      return;
    }
    const password = this.transferForm.controls.password.value;
    if (kind === 'transfer' && !password) {
      this.dialogError.set('Indiquez votre mot de passe.');
      return;
    }
    this.dialogPending.set(true);
    this.dialogError.set(null);
    try {
      await this.run(kind, user, password);
      this.dialogPending.set(false);
      this.closeDialog();
    } catch (error) {
      const apiError = toApiError(error);
      this.dialogPending.set(false);
      if (RETRYABLE.has(apiError.code)) {
        this.dialogError.set(apiError.message);
        this.transferForm.reset();
      } else {
        this.closeDialog();
        this.panelError.set(apiError.message);
        await this.afterRefusal(apiError);
      }
    }
  }

  private async run(kind: DialogKind, user: UserSummary, password: string): Promise<void> {
    const name = fullName(user);
    switch (kind) {
      case 'disable':
        this.setUser(await this.api.disable(user.id));
        this.toast.show('Compte désactivé. Ses sessions sont fermées.');
        return;
      case 'enable':
        this.setUser(await this.api.enable(user.id));
        this.toast.show('Compte réactivé');
        return;
      case 'delete':
        await this.api.remove(user.id);
        this.toast.show(`Compte de ${name} supprimé`);
        await this.router.navigateByUrl('/users');
        return;
      case 'transfer':
        await this.api.transferSuperadmin(user.id, password);
        this.toast.show(`${name} est maintenant superadmin`);
        await this.session.reloadProfile().catch(() => null);
        await this.reload();
        return;
    }
  }

  /**
   * Refus de l'API : les droits de l'acteur ou l'état de la personne ont changé depuis
   * l'affichage. Profil et fiche rechargés (les cases et les boutons suivent).
   */
  private async afterRefusal(error: ApiError): Promise<void> {
    if (error.code === 'USER_NOT_FOUND') {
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

  /** Affiche la personne ; les cases en cours de modification sont gardées si rien n'a changé. */
  private setUser(user: UserSummary): void {
    const previous = this.user();
    this.user.set(user);
    if (previous?.id !== user.id || !samePermissions(previous.permissions, user.permissions)) {
      this.draft.set(new Set(user.permissions));
    }
    this.loadError.set(null);
    this.notFound.set(false);
  }

  private showLoadError(error: ApiError): void {
    const missing = error.code === 'USER_NOT_FOUND' || error.code === 'INVALID_ID';
    this.notFound.set(missing);
    this.loadError.set(missing ? null : error.message);
    if (missing) {
      this.user.set(null);
    }
  }
}
