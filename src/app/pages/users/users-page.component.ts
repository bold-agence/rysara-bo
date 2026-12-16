import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Params, Router, RouterLink } from '@angular/router';
import { SessionService } from '../../core/auth/session.service';
import { LIST_PAGE_SIZE, pageFromParam } from '../../core/format/page-items';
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
import { PagerComponent } from '../../shared/pager/pager.component';
import { InvitePanelComponent } from './invite-panel.component';
import { SKELETON_ROWS } from '../../core/ui/skeleton';
import { FadeInDirective } from '../../shared/motion/fade-in.directive';
import { TabInkDirective } from '../../shared/motion/tab-ink.directive';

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

/** Personnes par page. */
export const USERS_PER_PAGE = LIST_PAGE_SIZE;

/** Onglet de l'écran : l'équipe, ou l'invitation (`?vue=inviter`). */
export type UsersView = 'team' | 'invite';

/** Onglet et page lus dans l'adresse (une valeur incorrecte est ignorée). */
export function usersViewFromParams(params: Params): { view: UsersView; page: number } {
  return {
    view: params['vue'] === 'inviter' ? 'invite' : 'team',
    page: pageFromParam(params['page']),
  };
}

/**
 * Utilisateurs : l'équipe (rôle, accès, statut), chaque ligne menant à la fiche de la personne
 * (« Mon compte » pour sa propre ligne), 10 par page, et l'onglet « Inviter une personne » (formulaire
 * et cases des permissions en pleine largeur). Onglet et page gardés dans l'adresse
 * (`/users?vue=inviter`, `/users?page=2`).
 *
 * La liste et le catalogue des permissions sont chargés ensemble, et les colonnes n'apparaissent
 * qu'une fois les deux réponses arrivées : rien ne bouge ensuite (pas de décalage de mise en page).
 */
@Component({
  selector: 'ry-users-page',
  imports: [
    RouterLink,
    PageHeaderComponent,
    PagerComponent,
    InvitePanelComponent,
    TabInkDirective,
    FadeInDirective,
  ],
  templateUrl: './users-page.component.html',
  styleUrl: './users-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'page' },
})
export class UsersPageComponent {
  private readonly api = inject(UsersApi);
  private readonly catalogs = inject(PermissionCatalogService);
  private readonly session = inject(SessionService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  private readonly address = toSignal(this.route.queryParams, { initialValue: {} as Params });
  protected readonly view = computed(() => usersViewFromParams(this.address()).view);
  protected readonly perPage = USERS_PER_PAGE;
  protected readonly pagerUnit = ['personne', 'personnes'] as const;

  protected readonly ready = signal(false);
  protected readonly skeletonRows = SKELETON_ROWS;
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

  /** Page demandée, ramenée à la dernière page existante. */
  protected readonly page = computed(() => {
    const pages = Math.max(1, Math.ceil(this.users().length / USERS_PER_PAGE));
    return Math.min(usersViewFromParams(this.address()).page, pages);
  });

  protected readonly pageRows = computed(() => {
    const start = (this.page() - 1) * USERS_PER_PAGE;
    return this.rows().slice(start, start + USERS_PER_PAGE);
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

  protected show(view: UsersView): void {
    if (view !== this.view()) {
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { vue: view === 'invite' ? 'inviter' : null, page: null },
      });
    }
  }

  protected goToPage(page: number): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { page: page > 1 ? page : null },
      queryParamsHandling: 'merge',
    });
    window.scrollTo({ top: 0 });
  }

  /** Invitation envoyée : la liste est relue et l'équipe montrée, la personne y apparaît. */
  protected invited(): void {
    void this.loadList();
    this.show('team');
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
