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
import { SessionService } from '../../core/auth/session.service';
import { toApiError } from '../../core/http/api-error';
import { BadgesService } from '../../core/navigation/badges.service';
import {
  EMPTY_FILTERS,
  ReservationFilters,
  SEARCH_MAX_LENGTH,
  filtersFromParams,
  filtersToParams,
  filtersToQuery,
  pageCount,
  periodError,
  rangeLabel,
  withFilter,
} from '../../core/reservations/reservation-filters';
import {
  SOURCES,
  SOURCE_LABELS,
  STATUS_TABS,
  amountLabel,
  guestName,
  nightsLabel,
  receivedLabel,
  shortDate,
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
import { PageHeaderComponent } from '../../shared/page-header/page-header.component';
import {
  FormResult,
  ReservationFormDialogComponent,
} from '../../shared/reservation-form/reservation-form-dialog.component';

/** Attente après la dernière lettre tapée avant de chercher. */
const SEARCH_DELAY_MS = 400;

/** Pages proposées autour de la page courante (les autres : « … »). */
function pageItems(current: number, pages: number): (number | null)[] {
  const shown = new Set([1, pages, current - 1, current, current + 1]);
  const items: (number | null)[] = [];
  for (let page = 1; page <= pages; page++) {
    if (shown.has(page)) {
      items.push(page);
    } else if (items.at(-1) !== null) {
      items.push(null);
    }
  }
  return items;
}

/**
 * Liste des réservations, comme l'écran « Réservations » du template : recherche, provenance,
 * onglets par statut avec leurs nombres, lignes vers la fiche, pages de 25. Ajouts : filtres par
 * hébergement et par période (séjours qui la chevauchent), dans le style du template.
 *
 * Les filtres vivent dans l'adresse ; la liste est redemandée à l'API à chaque changement, les
 * lignes précédentes restant affichées pendant le chargement (pas de saut de mise en page).
 */
@Component({
  selector: 'ry-reservations-page',
  imports: [RouterLink, PageHeaderComponent, ReservationFormDialogComponent],
  templateUrl: './reservations-page.component.html',
  styleUrl: './reservations-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'fade page' },
})
export class ReservationsPageComponent {
  private readonly api = inject(ReservationsApi);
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
  protected readonly listError = signal<string | null>(null);
  protected readonly loading = signal(false);
  protected readonly accommodations = signal<readonly AccommodationOption[]>([]);
  protected readonly formOpen = signal(false);

  protected readonly canManage = computed(() => this.session.can('reservations.manage'));
  protected readonly canBlock = computed(() => this.session.can('availability.edit'));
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
    return (this.list()?.items ?? []).map((item) => ({
      reference: item.reference,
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

  protected readonly hasFilters = computed(() => {
    const { source, accommodationId, from, to, q } = this.filters();
    return !!(source || accommodationId || from || to || q);
  });

  protected readonly pager = computed(() => {
    const list = this.list();
    if (!list) {
      return null;
    }
    const pages = pageCount(list.total);
    const page = Math.min(this.filters().page, pages);
    return {
      page,
      pages,
      items: pageItems(page, pages),
      range: rangeLabel(page, list.total),
    };
  });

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

  protected clearFilters(): void {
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
    } else if (result.kind === 'blocked') {
      const year = new Date().getUTCFullYear();
      this.toast.show(
        `${result.accommodation} indisponible du ${shortDate(result.from, year)} au ${shortDate(result.to, year)}`,
      );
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
