import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { map } from 'rxjs';
import { SessionService } from '../../core/auth/session.service';
import { AvailabilityApi } from '../../core/availability/availability-api';
import {
  GRID_NIGHTS,
  addDays,
  gridRangeLabel,
  isIsoDate,
  monthOf,
  nightsFrom,
  shortDay,
} from '../../core/availability/availability-dates';
import {
  AvailabilityRights,
  EntryAction,
  GridCell,
  GridRow,
  dayHeaders,
  gridRows,
  itemCountLabel,
  mergeRows,
  monthItems,
  nightDetail,
  soldMessage,
  statusMessage,
} from '../../core/availability/availability-view';
import { AvailabilityGrid, BatchDetail } from '../../core/availability/availability.model';
import { openingRange } from '../../core/availability/sold-elsewhere';
import { toApiError } from '../../core/http/api-error';
import { BadgesService } from '../../core/navigation/badges.service';
import { SKELETON_ROWS } from '../../core/ui/skeleton';
import { ToastService } from '../../core/ui/toast.service';
import { ConfirmDialogComponent } from '../../shared/confirm-dialog/confirm-dialog.component';
import { PageHeaderComponent } from '../../shared/page-header/page-header.component';
import {
  FormPreset,
  FormResult,
  ReservationFormDialogComponent,
} from '../../shared/reservation-form/reservation-form-dialog.component';
import { todayInDakar } from '../../shared/reservation-form/reservation-form';
import { MonthListComponent } from './month-list.component';
import { NightDialogComponent } from './night-dialog.component';
import {
  SoldElsewhereDialogComponent,
  SoldElsewhereSaved,
} from './sold-elsewhere-dialog.component';

/** Lignes de « Ce mois-ci » avant « Voir les N du mois » (comme le template). */
const MONTH_TOP = 5;

/** Fenêtre de saisie ouverte : nouvelle saisie (préremplie ou non) ou indisponibilité à modifier. */
type FormState =
  | { readonly kind: 'new'; readonly preset: FormPreset | null }
  | { readonly kind: 'batch'; readonly batch: BatchDetail };

/**
 * Disponibilités, comme l'écran du template : grille de 30 nuits par hébergement en ligne
 * (statut, chambres à vendre, réservations, prix), « Ce mois-ci », « Ajouter au calendrier », et
 * les fenêtres « Nuit du … », « Tout le mois », « Chambres prises par type ».
 *
 * - La première nuit vit dans l'adresse (`?from=AAAA-MM-JJ`) ; sans elle, aujourd'hui.
 * - Les actions en un clic (vendre une chambre ailleurs, « + », Réservable / Fermé) partent tout
 *   de suite (choix validé) ; la grille prend les nuits recalculées par l'API.
 * - Lecture seule sans availability.edit : boutons grisés, sans fenêtre de saisie.
 * - Pendant un chargement, la grille précédente reste affichée (pas de saut de mise en page).
 */
@Component({
  selector: 'ry-availability-page',
  imports: [
    PageHeaderComponent,
    ConfirmDialogComponent,
    MonthListComponent,
    NightDialogComponent,
    SoldElsewhereDialogComponent,
    ReservationFormDialogComponent,
  ],
  templateUrl: './availability-page.component.html',
  styleUrl: './availability-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'page' },
})
export class AvailabilityPageComponent {
  private readonly api = inject(AvailabilityApi);
  private readonly session = inject(SessionService);
  private readonly badges = inject(BadgesService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  /** Aujourd'hui selon le navigateur, en attendant celui de l'API (`today` de la grille). */
  private readonly localToday = todayInDakar();

  protected readonly from = toSignal(
    this.route.queryParams.pipe(
      map((params) => {
        const from = params['from'];
        return typeof from === 'string' && isIsoDate(from) ? from : null;
      }),
    ),
    { initialValue: null },
  );

  protected readonly grid = signal<AvailabilityGrid | null>(null);
  protected readonly gridError = signal<string | null>(null);
  protected readonly loading = signal(false);
  protected readonly skeletonRows = SKELETON_ROWS;
  protected readonly monthGrid = signal<AvailabilityGrid | null>(null);
  protected readonly monthError = signal<string | null>(null);
  protected readonly actionError = signal<string | null>(null);

  protected readonly night = signal<{ accommodationId: number; night: string } | null>(null);
  protected readonly monthAll = signal(false);
  protected readonly soldElsewhere = signal<{ from: string; to: string } | null>(null);
  protected readonly form = signal<FormState | null>(null);

  protected readonly rights = computed<AvailabilityRights>(() => ({
    edit: this.session.can('availability.edit'),
    createReservation: this.session.can('reservations.manage'),
    seeReservations:
      this.session.can('reservations.view') || this.session.can('reservations.manage'),
  }));

  protected readonly today = computed(() => this.grid()?.today ?? this.localToday);
  protected readonly start = computed(() => this.from() ?? this.today());
  protected readonly nights = computed(() => nightsFrom(this.start(), GRID_NIGHTS));
  protected readonly rangeLabel = computed(() => gridRangeLabel(this.start()));
  protected readonly isToday = computed(() => this.start() === this.today());
  protected readonly month = computed(() => monthOf(this.start()));

  protected readonly days = computed(() => {
    const grid = this.grid();
    return dayHeaders(grid ? nightsFrom(grid.from, GRID_NIGHTS) : this.nights(), this.today());
  });
  protected readonly rows = computed<readonly GridRow[]>(() => {
    const grid = this.grid();
    return grid ? gridRows(grid, this.rights()) : [];
  });

  protected readonly monthList = computed(() => {
    const grid = this.monthGrid();
    return grid ? monthItems(grid, this.rights()) : [];
  });
  protected readonly monthTop = computed(() => this.monthList().slice(0, MONTH_TOP));
  protected readonly monthCount = computed(() => itemCountLabel(this.monthList().length));

  protected readonly nightView = computed(() => {
    const selected = this.night();
    const grid = this.grid();
    if (!selected || !grid) {
      return null;
    }
    const accommodation = grid.accommodations.find(({ id }) => id === selected.accommodationId);
    const cell = accommodation?.nights.find(({ night }) => night === selected.night);
    return accommodation && cell ? nightDetail(accommodation, cell, grid, this.rights()) : null;
  });

  protected readonly hasAddPanel = computed(
    () => this.rights().edit || this.rights().createReservation,
  );

  private gridSequence = 0;
  private monthSequence = 0;
  /** Cases en cours d'envoi : un second clic attend la réponse. */
  private readonly busy = new Set<string>();

  constructor() {
    effect(() => {
      const start = this.start();
      untracked(() => void this.loadGrid(start));
    });
    effect(() => {
      const month = this.month();
      untracked(() => void this.loadMonth(month.from, month.to));
    });
  }

  // ── Navigation

  protected shift(direction: 1 | -1): void {
    this.go(addDays(this.start(), direction * GRID_NIGHTS));
  }

  protected goToday(): void {
    this.go(null);
  }

  private go(from: string | null): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: { from } });
  }

  protected async retry(): Promise<void> {
    await Promise.all([
      this.loadGrid(this.start()),
      this.loadMonth(this.month().from, this.month().to),
    ]);
  }

  // ── Actions en un clic

  protected sell(row: GridRow, cell: GridCell): void {
    if (cell.canSell) {
      void this.apply(row, cell, 'SELL_ELSEWHERE', (next) =>
        soldMessage(row.name, cell.night, next.freeRooms),
      );
    }
  }

  protected undo(row: GridRow, cell: GridCell): void {
    if (cell.canUndo) {
      void this.apply(row, cell, 'CANCEL_SALE', (next) =>
        soldMessage(row.name, cell.night, next.freeRooms),
      );
    }
  }

  protected toggle(row: GridRow, cell: GridCell): void {
    if (cell.canToggle) {
      void this.apply(row, cell, cell.closed ? 'REOPEN' : 'CLOSE', (next) =>
        statusMessage(row.name, cell.night, next.closed),
      );
    }
  }

  private async apply(
    row: GridRow,
    cell: GridCell,
    action: 'SELL_ELSEWHERE' | 'CANCEL_SALE' | 'CLOSE' | 'REOPEN',
    message: (next: { freeRooms: number; closed: boolean }) => string,
  ): Promise<void> {
    const key = `${row.id}|${cell.night}`;
    if (this.busy.has(key)) {
      return;
    }
    this.busy.add(key);
    this.actionError.set(null);
    try {
      const result = await this.api.change({
        action,
        accommodationIds: [row.id],
        from: cell.night,
        to: addDays(cell.night, 1),
        ...(action === 'SELL_ELSEWHERE' || action === 'CANCEL_SALE' ? { quantity: 1 } : {}),
      });
      this.grid.update((grid) => (grid ? mergeRows(grid, result.accommodations) : grid));
      const next = result.accommodations
        .find(({ id }) => id === row.id)
        ?.nights.find(({ night }) => night === cell.night);
      if (next) {
        this.toast.show(message(next));
      }
      void this.refreshMonth();
    } catch (error) {
      this.actionError.set(toApiError(error).message);
    } finally {
      this.busy.delete(key);
    }
  }

  // ── Fenêtres

  protected openNight(row: GridRow, cell: GridCell): void {
    this.night.set({ accommodationId: row.id, night: cell.night });
  }

  /** « Modifications multiples » d'un hébergement : à partir de la grille (ou d'aujourd'hui). */
  protected openTaken(from = this.start(), to = addDays(from, 1)): void {
    this.night.set(null);
    this.monthAll.set(false);
    this.soldElsewhere.set(openingRange(from, to, this.today()));
  }

  protected openForm(preset: FormPreset | null = null): void {
    this.night.set(null);
    this.form.set({ kind: 'new', preset });
  }

  /** « Rendre indisponible » du panneau : formulaire d'indisponibilité, à partir d'aujourd'hui. */
  protected blockNew(): void {
    const today = this.today();
    this.openForm({ kind: 'block', accommodationId: null, from: today, to: addDays(today, 1) });
  }

  protected blockFromNight(): void {
    const view = this.nightView();
    if (view) {
      this.openForm({
        kind: 'block',
        accommodationId: view.accommodationId,
        from: view.night,
        to: addDays(view.night, 1),
      });
    }
  }

  protected createFromNight(): void {
    const view = this.nightView();
    if (view) {
      this.openForm({
        kind: 'reservation',
        accommodationId: view.accommodationId,
        from: view.night,
        to: addDays(view.night, 1),
      });
    }
  }

  /** Ligne du détail d'une nuit ou de la liste du mois. */
  protected async openEntry(action: EntryAction): Promise<void> {
    switch (action.kind) {
      case 'reservation':
        await this.router.navigate(['/reservations', action.reference]);
        return;
      case 'soldElsewhere':
        this.openTaken(action.from, action.to);
        return;
      case 'batch':
        try {
          const batch = await this.api.batch(action.batchId);
          this.night.set(null);
          this.monthAll.set(false);
          this.form.set({ kind: 'batch', batch });
        } catch (error) {
          this.actionError.set(toApiError(error).message);
          this.night.set(null);
          this.monthAll.set(false);
        }
        return;
    }
  }

  protected takenSaved(saved: SoldElsewhereSaved): void {
    this.soldElsewhere.set(null);
    this.grid.update((grid) => (grid ? mergeRows(grid, saved.result.accommodations) : grid));
    this.toast.show(saved.message);
    void this.refreshMonth();
  }

  protected async formSaved(result: FormResult): Promise<void> {
    this.form.set(null);
    switch (result.kind) {
      case 'created':
        this.toast.show(`Réservation ${result.reservation.reference} enregistrée`);
        void this.badges.load();
        break;
      case 'blocked':
        this.toast.show(
          `${result.accommodation} indisponible du ${shortDay(result.from)} au ${shortDay(result.to)}`,
        );
        break;
      case 'batchUpdated':
        if (!result.changed) {
          return;
        }
        this.toast.show('Indisponibilité modifiée');
        break;
      case 'batchLifted':
        this.toast.show(
          result.started ? "Indisponibilité levée dès aujourd'hui" : 'Indisponibilité levée',
        );
        break;
      case 'updated':
        return;
    }
    await Promise.all([this.loadGrid(this.start(), true), this.refreshMonth()]);
  }

  // ── Chargements

  /** Grille des 30 nuits ; la précédente reste affichée pendant le chargement. */
  private async loadGrid(start: string, quiet = false): Promise<void> {
    const sequence = ++this.gridSequence;
    if (!quiet) {
      this.loading.set(true);
    }
    try {
      const grid = await this.api.grid(start, addDays(start, GRID_NIGHTS));
      if (sequence === this.gridSequence) {
        this.grid.set(grid);
        this.gridError.set(null);
      }
    } catch (error) {
      if (sequence === this.gridSequence) {
        this.gridError.set(toApiError(error).message);
      }
    } finally {
      if (sequence === this.gridSequence) {
        this.loading.set(false);
      }
    }
  }

  private async loadMonth(from: string, to: string): Promise<void> {
    const sequence = ++this.monthSequence;
    try {
      const grid = await this.api.grid(from, to);
      if (sequence === this.monthSequence) {
        this.monthGrid.set(grid);
        this.monthError.set(null);
      }
    } catch (error) {
      if (sequence === this.monthSequence) {
        this.monthError.set(toApiError(error).message);
      }
    }
  }

  private refreshMonth(): Promise<void> {
    const month = this.month();
    return this.loadMonth(month.from, month.to);
  }
}
