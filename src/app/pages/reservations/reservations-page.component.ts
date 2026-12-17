import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { mainPhotoView } from '../../core/accommodations/accommodation-labels';
import { SessionService } from '../../core/auth/session.service';
import { RuntimeConfigService } from '../../core/config/runtime-config.service';
import { panelFilterCount } from '../../core/format/filter-chip';
import { toApiError } from '../../core/http/api-error';
import { BadgesService } from '../../core/navigation/badges.service';
import {
  EMPTY_FILTERS,
  ReservationFilters,
  SEARCH_MAX_LENGTH,
  filtersFromParams,
  filtersToParams,
  filterChips,
  filtersToQuery,
  periodError,
  withFilter,
  withoutFilter,
} from '../../core/reservations/reservation-filters';
import {
  SOURCES,
  SOURCE_LABELS,
  STATUS_TABS,
  amountLabel,
  guestName,
  nightsLabel,
  receivedLabel,
  statusLabel,
  stayRange,
} from '../../core/reservations/reservation-labels';
import { ReservationListStateService } from '../../core/reservations/reservation-list-state.service';
import { ReservationLookupsService } from '../../core/reservations/reservation-lookups.service';
import { ReservationsApi } from '../../core/reservations/reservations-api';
import {
  AccommodationOption,
  ReservationList,
  ReservationSource,
  ReservationStatus,
} from '../../core/reservations/reservations.model';
import { ToastService } from '../../core/ui/toast.service';
import { FilterChipsComponent } from '../../shared/filter-chips/filter-chips.component';
import { PageHeaderComponent } from '../../shared/page-header/page-header.component';
import { PagerComponent } from '../../shared/pager/pager.component';
import {
  FormResult,
  ReservationFormDialogComponent,
} from '../../shared/reservation-form/reservation-form-dialog.component';
import { SKELETON_ROWS } from '../../core/ui/skeleton';
import { FadeInDirective } from '../../shared/motion/fade-in.directive';
import { TabInkDirective } from '../../shared/motion/tab-ink.directive';

/** Attente après la dernière lettre tapée avant de chercher. */
const SEARCH_DELAY_MS = 400;

/**
 * Liste des réservations, comme l'écran « Réservations » du template : recherche, provenance,
 * onglets par statut avec leurs nombres, lignes vers la fiche, pages de 10. Ajouts : filtres par
 * hébergement et par période (séjours qui la chevauchent), dans le style du template.
 *
 * Les filtres vivent dans l'adresse ; la liste est redemandée à l'API à chaque changement, les
 * lignes précédentes restant affichées pendant le chargement (pas de saut de mise en page).
 */
@Component({
  selector: 'ry-reservations-page',
  imports: [
    RouterLink,
    PageHeaderComponent,
    FilterChipsComponent,
    PagerComponent,
    ReservationFormDialogComponent,
    TabInkDirective,
    FadeInDirective,
  ],
  templateUrl: './reservations-page.component.html',
  styleUrl: './reservations-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'page' },
})
export class ReservationsPageComponent {
  private readonly api = inject(ReservationsApi);
  private readonly runtimeConfig = inject(RuntimeConfigService);
  private readonly lookups = inject(ReservationLookupsService);
  private readonly listState = inject(ReservationListStateService);
  private readonly session = inject(SessionService);
  private readonly badges = inject(BadgesService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly filters = toSignal(this.route.queryParams.pipe(map(filtersFromParams)), {
    initialValue: EMPTY_FILTERS,
  });

  protected readonly list = signal<ReservationList | null>(null);
  /** Onglet de la liste affichée : à chaque changement, la liste apparaît en fondu. */
  protected readonly shownTab = signal<string | null>(null);
  protected readonly skeletonRows = SKELETON_ROWS;
  protected readonly listError = signal<string | null>(null);
  protected readonly loading = signal(false);
  protected readonly accommodations = signal<readonly AccommodationOption[]>([]);
  protected readonly formOpen = signal(false);

  protected readonly canManage = computed(() => this.session.can('reservations.manage'));
  protected readonly searchMaxLength = SEARCH_MAX_LENGTH;
  protected readonly sources = SOURCES.map((value) => ({ value, label: SOURCE_LABELS[value] }));
  protected readonly periodError = computed(() => periodError(this.filters()));

  protected readonly tabs = computed(() => {
    const counts = this.list()?.counts;
    const current = this.filters().status;
    return STATUS_TABS.map((tab) => ({
      ...tab,
      on: tab.status === current,
      count: counts ? counts[tab.status ?? 'ALL'] : null,
    }));
  });

  protected readonly rows = computed(() => {
    const year = new Date().getUTCFullYear();
    const items = this.list()?.items ?? [];
    const siteUrl = items.length ? this.runtimeConfig.config.siteUrl : '';
    return items.map((item) => ({
      reference: item.reference,
      // Vignette des cartes sur écran étroit (comme le template) ; null : aucune image.
      photo: mainPhotoView(siteUrl, item.accommodation.photo, item.accommodation.nameFr),
      link: ['/reservations', item.reference],
      client: guestName(item.guest),
      received: receivedLabel(item, year),
      source: item.sourceLabel,
      accommodation: item.accommodation.nameFr,
      range: stayRange(item.checkIn, item.checkOut, year),
      nights: nightsLabel(item.nights),
      amount: amountLabel(item.amount),
      status: statusLabel(item),
      statusClass: `badge badge--${item.status === 'PENDING' && item.source !== 'WEBSITE' ? 'waiting' : item.status.toLowerCase()}`,
    }));
  });

  protected readonly chips = computed(() => filterChips(this.filters(), this.accommodations()));
  protected readonly hasFilters = computed(() => this.chips().length > 0);
  /** Filtres du panneau actifs (« Filtres (2) ») ; la recherche est à part. */
  protected readonly filterCount = computed(() => panelFilterCount(this.chips()));
  /** Panneau des filtres : replié par défaut, ouvert d'office si la période est incohérente. */
  private readonly panelOpen = signal(false);
  protected readonly panelShown = computed(() => this.panelOpen() || !!this.periodError());
  protected readonly pagerUnit = ['réservation', 'réservations'] as const;

  protected readonly emptyText = computed(() =>
    this.hasFilters() || this.filters().status
      ? 'Aucune réservation ne correspond à ces filtres.'
      : 'Aucune réservation pour le moment.',
  );

  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  private sequence = 0;

  constructor() {
    effect(() => {
      const filters = this.filters();
      untracked(() => void this.load(filters));
    });
    void this.loadAccommodations();
    inject(DestroyRef).onDestroy(() => this.clearSearchTimer());
  }

  protected async load(filters: ReservationFilters = this.filters()): Promise<void> {
    if (periodError(filters)) {
      return;
    }
    const sequence = ++this.sequence;
    this.loading.set(true);
    try {
      const list = await this.api.list(filtersToQuery(filters));
      if (sequence !== this.sequence) {
        return;
      }
      this.list.set(list);
      this.shownTab.set(filters.status ?? 'ALL');
      this.listError.set(null);
      this.listState.remember({
        references: list.items.map(({ reference }) => reference),
        params: filtersToParams(filters),
      });
    } catch (error) {
      if (sequence === this.sequence) {
        this.listError.set(toApiError(error).message);
      }
    } finally {
      if (sequence === this.sequence) {
        this.loading.set(false);
      }
    }
  }

  private async loadAccommodations(): Promise<void> {
    try {
      this.accommodations.set(await this.lookups.accommodations());
    } catch {
      // Le filtre par hébergement reste vide ; la liste marche sans lui.
    }
  }

  protected setStatus(status: ReservationStatus | null): void {
    this.apply(withFilter(this.filters(), { status }));
  }

  protected setSource(value: string): void {
    const source = (SOURCES as string[]).includes(value) ? (value as ReservationSource) : null;
    this.apply(withFilter(this.filters(), { source }));
  }

  protected setAccommodation(value: string): void {
    const accommodationId = /^\d+$/.test(value) ? Number(value) : null;
    this.apply(withFilter(this.filters(), { accommodationId }));
  }

  protected setDate(key: 'from' | 'to', value: string): void {
    this.apply(withFilter(this.filters(), { [key]: value || null }));
  }

  /** Recherche : 400 ms après la dernière lettre (sans empiler l'historique). */
  protected search(value: string, immediate = false): void {
    this.clearSearchTimer();
    const q = value.trim().slice(0, SEARCH_MAX_LENGTH);
    if (q === this.filters().q) {
      return;
    }
    const run = () => this.apply(withFilter(this.filters(), { q }), true);
    if (immediate) {
      run();
    } else {
      this.searchTimer = setTimeout(run, SEARCH_DELAY_MS);
    }
  }

  protected togglePanel(): void {
    this.panelOpen.set(!this.panelShown());
  }

  protected removeFilter(key: string): void {
    if (key === 'q') {
      this.clearSearchTimer();
    }
    this.apply(withoutFilter(this.filters(), key));
  }

  protected clearFilters(): void {
    this.clearSearchTimer();
    this.apply({ ...EMPTY_FILTERS, status: this.filters().status });
  }

  protected goToPage(page: number): void {
    this.apply({ ...this.filters(), page });
    window.scrollTo({ top: 0 });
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

  private apply(filters: ReservationFilters, replaceUrl = false): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: filtersToParams(filters),
      replaceUrl,
    });
  }

  private clearSearchTimer(): void {
    if (this.searchTimer !== null) {
      clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }
  }
}
