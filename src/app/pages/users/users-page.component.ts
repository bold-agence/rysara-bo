import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { SessionService } from '../../core/auth/session.service';
import { toApiError } from '../../core/http/api-error';
import { PermissionCatalog } from '../../core/users/permission-catalog';
import { PermissionCatalogService } from '../../core/users/permission-catalog.service';
import {
  STATUS_LABELS,
  accessSummary,
  fullName,
  initialOf,
  roleLabel,
  statusDetail,
} from '../../core/users/user-labels';
import { UsersApi } from '../../core/users/users-api';
import { UserSummary } from '../../core/users/users.model';
import { PageHeaderComponent } from '../../shared/page-header/page-header.component';
import { InvitePanelComponent } from './invite-panel.component';

/** Ligne de la liste. */
interface UserRow {
  readonly id: number;
  readonly link: string;
  readonly initial: string;
  readonly name: string;
  readonly email: string;
  readonly isMe: boolean;
  readonly role: string;
  readonly access: string;
  readonly status: string;
  readonly detail: string | null;
  readonly disabled: boolean;
}

/**
 * Utilisateurs : l'équipe (rôle, accès, statut), chaque ligne menant à la fiche de la personne
 * (« Mon compte » pour sa propre ligne), et l'encart « Inviter une personne ».
 *
 * La liste et le catalogue des permissions sont chargés ensemble, et les colonnes n'apparaissent
 * qu'une fois les deux réponses arrivées : rien ne bouge ensuite (pas de décalage de mise en page).
 */
@Component({
  selector: 'ry-users-page',
  imports: [RouterLink, PageHeaderComponent, InvitePanelComponent],
  templateUrl: './users-page.component.html',
  styleUrl: './users-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'fade page' },
})
export class UsersPageComponent {
  private readonly api = inject(UsersApi);
  private readonly catalogs = inject(PermissionCatalogService);
  private readonly session = inject(SessionService);
  private readonly route = inject(ActivatedRoute);

  protected readonly ready = signal(false);
  protected readonly users = signal<readonly UserSummary[]>([]);
  protected readonly listError = signal<string | null>(null);
  protected readonly listPending = signal(false);
  protected readonly catalog = signal<PermissionCatalog | null>(null);
  protected readonly catalogError = signal<string | null>(null);
  protected readonly catalogPending = signal(false);

  protected readonly rows = computed<UserRow[]>(() => {
    const me = this.session.user()?.id;
    const permissions = this.catalog()?.permissions ?? null;
    const now = new Date();
    return this.users().map((user) => ({
      id: user.id,
      link: user.id === me ? '/account' : `/users/${user.id}`,
      initial: initialOf(user),
      name: fullName(user),
      email: user.email,
      isMe: user.id === me,
      role: roleLabel(user),
      access: accessSummary(user, permissions),
      status: STATUS_LABELS[user.status],
      detail: statusDetail(user, now),
      disabled: user.status === 'DISABLED',
    }));
  });

  constructor() {
    void Promise.allSettled([this.loadList(), this.loadCatalog()]).then(() => {
      this.ready.set(true);
      this.prefetchUserPage();
    });
  }

  /**
   * Code de la fiche (route sœur `:id`) chargé d'avance, quand le navigateur n'a rien à faire : un
   * clic sur une ligne ouvre la fiche sans attendre le réseau.
   */
  private prefetchUserPage(): void {
    const route = this.route.parent?.routeConfig?.children?.find(({ path }) => path === ':id');
    const load = () => void Promise.resolve(route?.loadComponent?.()).catch(() => null);
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(load, { timeout: 3000 });
    } else {
      setTimeout(load, 1000);
    }
  }

  protected async loadList(): Promise<void> {
    this.listPending.set(true);
    try {
      this.users.set(await this.api.list());
      this.listError.set(null);
    } catch (error) {
      this.listError.set(toApiError(error).message);
    } finally {
      this.listPending.set(false);
    }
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
}
