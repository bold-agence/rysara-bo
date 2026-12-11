import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { EntryAction, MonthItem } from '../../core/availability/availability-view';

/**
 * Lignes « Ce mois-ci » et « Tout le mois », comme le template : carré de couleur, provenance,
 * client ou nombre de chambres, hébergement, période. Une réservation est un lien vers sa fiche ;
 * une indisponibilité modifiable, un bouton ; le reste, une ligne simple.
 */
@Component({
  selector: 'ry-month-list',
  imports: [NgTemplateOutlet, RouterLink],
  templateUrl: './month-list.component.html',
  styleUrl: './month-list.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MonthListComponent {
  readonly items = input.required<readonly MonthItem[]>();
  readonly opened = output<EntryAction>();

  protected reference(item: MonthItem): string | null {
    return item.open?.kind === 'reservation' ? item.open.reference : null;
  }
}
