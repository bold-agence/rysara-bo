import {
  AnimationCallbackEvent,
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { AvailabilityApi } from '../../core/availability/availability-api';
import {
  addDays,
  isIsoDate,
  nightCountLabel,
  nightsBetween,
  shortDay,
} from '../../core/availability/availability-dates';
import {
  AvailabilityGrid,
  ChangeResult,
  GridAccommodation,
  SaleChannel,
} from '../../core/availability/availability.model';
import {
  TakenRow,
  coveringRange,
  datesError,
  isChanged,
  requestRows,
  refusalText,
  rowNote,
  rowState,
  savedMessage,
  squares,
  stepLabel,
  takenRow,
  withDates,
} from '../../core/availability/sold-elsewhere';
import { toApiError } from '../../core/http/api-error';
import { ConfirmDialogComponent } from '../../shared/confirm-dialog/confirm-dialog.component';
import { waitForDialogExit } from '../../shared/confirm-dialog/dialog-exit';

/** Ce que la fenêtre a enregistré : lignes recalculées et message de confirmation. */
export interface SoldElsewhereSaved {
  readonly result: ChangeResult;
  readonly message: string;
}

const OTHER_SOURCE_MAX_LENGTH = 100;

/**
 * « Chambres prises par type », comme la fenêtre du template : une période, la provenance
 * (« Réservé sur »), puis pour chaque hébergement en ligne le nombre de chambres prises (−/+),
 * chacun pouvant avoir ses propres dates. Lit la grille de la période (92 nuits au plus) pour
 * connaître le pris, le minimum (réservations confirmées ici) et le maximum ; enregistre en une
 * fois (SET_SOLD_ELSEWHERE).
 */
@Component({
  selector: 'ry-sold-elsewhere-dialog',
  imports: [ConfirmDialogComponent],
  templateUrl: './sold-elsewhere-dialog.component.html',
  styleUrl: './sold-elsewhere-dialog.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Retirée par le parent : le fondu de fermeture de la fenêtre va à son terme.
  host: { '(animate.leave)': 'leave($event)' },
})
export class SoldElsewhereDialogComponent implements OnInit {
  protected leave(event: AnimationCallbackEvent): void {
    waitForDialogExit(event);
  }

  private readonly api = inject(AvailabilityApi);

  /** Période proposée (déjà ramenée à aujourd'hui ou après). */
  readonly from = input.required<string>();
  readonly to = input.required<string>();
  readonly today = input.required<string>();

  readonly saved = output<SoldElsewhereSaved>();
  readonly dismissed = output<void>();

  protected readonly period = signal({ from: '', to: '' });
  protected readonly source = signal<SaleChannel>('BOOKING');
  protected readonly otherSource = signal('');
  protected readonly rows = signal<readonly TakenRow[]>([]);
  protected readonly grid = signal<AvailabilityGrid | null>(null);
  protected readonly loading = signal(false);
  protected readonly pending = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly otherSourceMaxLength = OTHER_SOURCE_MAX_LENGTH;

  protected readonly sources = computed(() => this.grid()?.sources ?? []);
  protected readonly anyChange = computed(() => this.rows().some(isChanged));
  protected readonly nightsText = computed(() => {
    const { from, to } = this.period();
    if (!isIsoDate(from) || !isIsoDate(to) || to <= from) {
      return '';
    }
    return `${nightCountLabel(nightsBetween(from, to))} · du ${shortDay(from)} au ${shortDay(to)}`;
  });
  protected readonly view = computed(() =>
    this.rows().map((row) => ({
      row,
      squares: squares(row),
      state: rowState(row),
      note: rowNote(row),
      less: stepLabel(row, -1),
      more: stepLabel(row, 1),
      nights: nightCountLabel(Math.max(0, nightsBetween(row.from, row.to))),
      changed: isChanged(row),
      minTo: addDays(row.from, 1),
    })),
  );

  private sequence = 0;

  ngOnInit(): void {
    this.period.set({ from: this.from(), to: this.to() });
    void this.reload([{ from: this.from(), to: this.to() }], (grid) =>
      grid.accommodations.map((accommodation) => takenRow(accommodation, this.from(), this.to())),
    );
  }

  protected minTo(from: string): string {
    return isIsoDate(from) ? addDays(from, 1) : this.today();
  }

  /** Période commune changée : les lignes non réglées à la main la suivent. */
  protected setPeriod(key: 'from' | 'to', value: string): void {
    const next = { ...this.period(), [key]: value };
    if (key === 'from' && isIsoDate(value) && (!isIsoDate(next.to) || next.to <= value)) {
      next.to = addDays(value, 1);
    }
    this.period.set(next);
    this.error.set(null);
    if (!isIsoDate(next.from) || !isIsoDate(next.to) || next.to <= next.from) {
      return;
    }
    const kept = this.rows().filter((row) => row.custom || isChanged(row));
    void this.reload([next, ...kept], (grid) =>
      this.rows().map((row) => {
        if (row.custom || isChanged(row)) {
          return row;
        }
        const accommodation = this.accommodation(grid, row.id);
        return accommodation ? takenRow(accommodation, next.from, next.to) : row;
      }),
    );
  }

  /** Dates propres à une ligne. */
  protected setRowDate(row: TakenRow, key: 'from' | 'to', value: string): void {
    const from = key === 'from' ? value : row.from;
    let to = key === 'to' ? value : row.to;
    if (key === 'from' && isIsoDate(from) && (!isIsoDate(to) || to <= from)) {
      to = addDays(from, Math.max(1, nightsBetween(row.from, row.to)));
    }
    if (!isIsoDate(from) || !isIsoDate(to) || to <= from) {
      return;
    }
    this.error.set(null);
    const others = this.rows().filter((other) => other.id !== row.id);
    void this.reload([{ from, to }, ...others], (grid) =>
      this.rows().map((current) => {
        const accommodation = this.accommodation(grid, current.id);
        if (current.id !== row.id || !accommodation) {
          return current;
        }
        return withDates(current, accommodation, from, to);
      }),
    );
  }

  /** −/+ : à partir de la valeur actuelle (deux clics rapides comptent deux fois). */
  protected step(row: TakenRow, delta: 1 | -1): void {
    this.rows.update((rows) =>
      rows.map((current) => {
        const taken = current.taken + delta;
        return current.id === row.id && taken >= current.minimum && taken <= current.maximum
          ? { ...current, taken }
          : current;
      }),
    );
    this.error.set(null);
  }

  protected setSource(value: string): void {
    this.source.set(value as SaleChannel);
    this.error.set(null);
  }

  protected dismiss(): void {
    if (!this.pending()) {
      this.dismissed.emit();
    }
  }

  protected async save(): Promise<void> {
    if (this.pending() || this.loading() || !this.anyChange()) {
      return;
    }
    const rows = this.rows();
    const invalid = datesError(rows, this.today());
    if (invalid) {
      this.error.set(invalid);
      return;
    }
    const other = this.otherSource().trim();
    if (this.source() === 'OTHER' && !other) {
      this.error.set('Précisez la provenance.');
      return;
    }
    this.pending.set(true);
    this.error.set(null);
    try {
      const result = await this.api.change({
        action: 'SET_SOLD_ELSEWHERE',
        rows: requestRows(rows),
        source: this.source(),
        ...(this.source() === 'OTHER' ? { otherSource: other } : {}),
      });
      this.saved.emit({ result, message: savedMessage(rows) });
    } catch (error) {
      const apiError = toApiError(error);
      const field = Object.keys(apiError.fields)
        .map((key) => apiError.fieldMessage(key))
        .find(Boolean);
      this.error.set(
        field ? `${refusalText(apiError, rows)} ${field}` : refusalText(apiError, rows),
      );
    } finally {
      this.pending.set(false);
    }
  }

  private accommodation(grid: AvailabilityGrid, id: number): GridAccommodation | undefined {
    return grid.accommodations.find((accommodation) => accommodation.id === id);
  }

  /**
   * Lit la grille couvrant toutes les périodes demandées (sauf si celle déjà lue suffit), puis
   * recalcule les lignes. Une réponse dépassée par une saisie plus récente est ignorée.
   */
  private async reload(
    ranges: readonly { from: string; to: string }[],
    build: (grid: AvailabilityGrid) => readonly TakenRow[],
  ): Promise<void> {
    const sequence = ++this.sequence;
    const range = coveringRange(ranges);
    if (!range) {
      this.error.set('Les périodes doivent tenir dans 92 nuits.');
      return;
    }
    const current = this.grid();
    if (current && current.from <= range.from && current.to >= range.to) {
      this.rows.set(build(current));
      return;
    }
    this.loading.set(true);
    try {
      const grid = await this.api.grid(range.from, range.to);
      if (sequence === this.sequence) {
        this.grid.set(grid);
        this.rows.set(build(grid));
      }
    } catch (error) {
      if (sequence === this.sequence) {
        this.error.set(toApiError(error).message);
      }
    } finally {
      if (sequence === this.sequence) {
        this.loading.set(false);
      }
    }
  }
}
