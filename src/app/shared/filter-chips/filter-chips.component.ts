import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FilterChip } from '../../core/format/filter-chip';

/**
 * Filtres actifs au-dessus d'une liste (Réservations, Messages) : une étiquette retirable par
 * filtre, puis « Effacer les filtres ». Rien n'est affiché sans filtre actif.
 */
@Component({
  selector: 'ry-filter-chips',
  templateUrl: './filter-chips.component.html',
  styleUrl: './filter-chips.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FilterChipsComponent {
  readonly chips = input.required<readonly FilterChip[]>();
  /** Nombre de résultats (« 12 résultats »), annoncé quand il change. */
  readonly results = input<string | null>(null);

  readonly removed = output<string>();
  readonly cleared = output<void>();
}
