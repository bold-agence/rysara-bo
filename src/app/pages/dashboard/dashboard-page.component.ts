import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { SessionService } from '../../core/auth/session.service';
import { RuntimeConfigService } from '../../core/config/runtime-config.service';
import { DashboardApi } from '../../core/dashboard/dashboard-api';
import {
  DashboardLink,
  arrivalRows,
  kpis,
  messageRows,
  toProcessRows,
  todayTitle,
  weekDays,
  weekRows,
  weekTitle,
} from '../../core/dashboard/dashboard-view';
import { Dashboard } from '../../core/dashboard/dashboard.model';
import { nightsFrom } from '../../core/availability/availability-dates';
import { toApiError } from '../../core/http/api-error';
import { unreadLabel } from '../../core/messages/message-labels';
import { BadgesService } from '../../core/navigation/badges.service';
import { NAV_ITEMS } from '../../core/navigation/nav-items';
import { ToastService } from '../../core/ui/toast.service';
import { PageHeaderComponent } from '../../shared/page-header/page-header.component';
import {
  FormResult,
  ReservationFormDialogComponent,
} from '../../shared/reservation-form/reservation-form-dialog.component';
import { DetailSkeletonComponent } from '../../shared/skeleton/detail-skeleton.component';

/** Actualisation tant que l'écran est ouvert et l'onglet visible (choix validé). */
export const DASHBOARD_REFRESH_MS = 5 * 60_000;
/** Au retour sur l'onglet : relu seulement si la dernière lecture date d'au moins une minute. */
export const DASHBOARD_RETURN_MIN_MS = 60_000;

/**
 * Tableau de bord, comme l'écran d'accueil du template : en-tête (date du jour, « Bonjour »,
 * raccourcis), 4 indicateurs, « À traiter », arrivées de la semaine, messages non lus et la grille
 * de la semaine. Tout vient de `GET /admin/dashboard` : un bloc qui vaut null (permission absente)
 * n'est pas affiché, et aucun montant n'est calculé ici.
 *
 * Actualisation (choix validé) : toutes les 5 minutes tant que l'onglet est visible, et au retour
 * sur l'onglet (au plus une fois par minute) ; rien quand l'onglet est caché. Une actualisation qui
 * échoue garde les chiffres affichés.
 */
@Component({
  selector: 'ry-dashboard-page',
  imports: [
    RouterLink,
    PageHeaderComponent,
    ReservationFormDialogComponent,
    DetailSkeletonComponent,
  ],
  templateUrl: './dashboard-page.component.html',
  styleUrl: './dashboard-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'page dash' },
})
export class DashboardPageComponent {
  private readonly api = inject(DashboardApi);
  private readonly session = inject(SessionService);
  private readonly config = inject(RuntimeConfigService);
  private readonly badges = inject(BadgesService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  protected readonly dashboard = signal<Dashboard | null>(null);
  /** Premier chargement en échec : rien à montrer. */
  protected readonly loadError = signal<string | null>(null);
  /** Actualisation en échec : les chiffres précédents restent affichés. */
  protected readonly refreshError = signal(false);
  protected readonly loading = signal(false);
  protected readonly formOpen = signal(false);
  private readonly now = signal(new Date());

  /** Heure de début de la dernière lecture (0 : jamais). */
  private lastLoad = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private destroyed = false;

  protected readonly canSeeReservations = computed(() =>
    this.session.can('reservations.view', 'reservations.manage'),
  );
  protected readonly canManage = computed(() => this.session.can('reservations.manage'));

  protected readonly label = computed(() => {
    const dashboard = this.dashboard();
    return dashboard ? todayTitle(dashboard.today) : 'Tableau de bord';
  });

  protected readonly kpis = computed(() => {
    const dashboard = this.dashboard();
    return dashboard
      ? kpis(dashboard).map((kpi) => ({
          ...kpi,
          link: this.allowed(kpi.link) ? kpi.link : null,
        }))
      : [];
  });

  protected readonly toProcess = computed(() => {
    const dashboard = this.dashboard();
    const block = dashboard?.toProcess;
    if (!block) {
      return null;
    }
    // Catégorie (chambre ou studio) lue dans la grille de la semaine, si elle est envoyée.
    const grid = dashboard.weekGrid?.accommodations ?? [];
    const categoryOf = (id: number) => grid.find((item) => item.id === id)?.category;
    return {
      total: block.total,
      rows: toProcessRows(
        block.items,
        this.config.config.siteUrl,
        this.now().getFullYear(),
        categoryOf,
      ),
    };
  });

  protected readonly arrivals = computed(() => {
    const dashboard = this.dashboard();
    return dashboard?.arrivals ? arrivalRows(dashboard.arrivals, dashboard.today) : null;
  });

  protected readonly messages = computed(() => {
    const block = this.dashboard()?.unreadMessages;
    if (!block) {
      return null;
    }
    return {
      label: unreadLabel(block.total),
      rows: messageRows(block.items, this.now()),
    };
  });

  protected readonly week = computed(() => {
    const grid = this.dashboard()?.weekGrid;
    if (!grid) {
      return null;
    }
    const nights = grid.accommodations[0]?.nights.map(({ night }) => night) ?? [];
    return {
      title: weekTitle(grid.from, grid.to),
      from: grid.from,
      days: weekDays(nights.length ? nights : nightsFrom(grid.from, 7), grid.today),
      rows: weekRows(grid.accommodations, grid.today),
    };
  });

  /** Aucun bloc à montrer (aucune des permissions qui les remplissent). */
  protected readonly empty = computed(() => {
    const dashboard = this.dashboard();
    return (
      !!dashboard &&
      !this.kpis().length &&
      !dashboard.toProcess &&
      !dashboard.arrivals &&
      !dashboard.unreadMessages &&
      !dashboard.weekGrid
    );
  });

  /** Colonne de droite : arrivées et/ou messages. */
  protected readonly hasSide = computed(() => !!this.arrivals() || !!this.messages());

  protected readonly refreshedAt = computed(() => {
    const now = this.now();
    return `${now.getHours()} h ${String(now.getMinutes()).padStart(2, '0')}`;
  });

  constructor() {
    const onVisibility = () => {
      if (document.visibilityState !== 'visible') {
        return;
      }
      const elapsed = Date.now() - this.lastLoad;
      if (elapsed >= DASHBOARD_RETURN_MIN_MS) {
        void this.load();
      } else {
        this.schedule(DASHBOARD_REFRESH_MS - elapsed);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.clearTimer();
      document.removeEventListener('visibilitychange', onVisibility);
    });
    void this.load();
  }

  /** Lecture du tableau de bord ; une seule à la fois. */
  protected async load(): Promise<void> {
    if (this.loading() || this.destroyed) {
      return;
    }
    this.clearTimer();
    this.lastLoad = Date.now();
    this.loading.set(true);
    try {
      const dashboard = await this.api.get();
      this.now.set(new Date());
      this.dashboard.set(dashboard);
      this.loadError.set(null);
      this.refreshError.set(false);
    } catch (error) {
      if (this.dashboard()) {
        this.refreshError.set(true);
      } else {
        this.loadError.set(toApiError(error).message);
      }
    } finally {
      this.loading.set(false);
      this.schedule(DASHBOARD_REFRESH_MS);
    }
  }

  protected openForm(): void {
    this.formOpen.set(true);
  }

  protected async saved(result: FormResult): Promise<void> {
    this.formOpen.set(false);
    void this.badges.load();
    if (result.kind === 'created') {
      this.toast.show(`Réservation ${result.reservation.reference} enregistrée`);
      await this.router.navigate(['/reservations', result.reservation.reference]);
    }
  }

  /** Le lien mène à un écran que la personne peut ouvrir (sinon l'indicateur n'est pas un lien). */
  private allowed(link: DashboardLink): boolean {
    const item = NAV_ITEMS.find(
      ({ path }) => link.path === path || link.path.startsWith(`${path}/`),
    );
    return !item || this.session.can(...item.permissions);
  }

  /** Prochaine lecture ; elle n'a lieu que si l'onglet est visible à ce moment-là. */
  private schedule(delay: number): void {
    this.clearTimer();
    if (this.destroyed) {
      return;
    }
    this.timer = setTimeout(
      () => {
        this.timer = null;
        if (document.visibilityState === 'visible') {
          void this.load();
        }
      },
      Math.max(0, delay),
    );
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}
