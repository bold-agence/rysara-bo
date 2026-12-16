import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { LIST_PAGE_SIZE, pageItems, pageRangeLabel, pagesFor } from '../../core/format/page-items';

/**
 * Pagination en bas de liste, comme le template (Réservations, Messages, Utilisateurs, Services) : à gauche « 26–50 sur
 * 73 réservations », à droite ‹ 1 2 3 › (les pages éloignées remplacées par « … »). Rien n'est
 * affiché s'il n'y a qu'une page. La page vit dans l'adresse de l'écran, qui reçoit `pageChange`.
 */
@Component({
  selector: 'ry-pager',
  templateUrl: './pager.component.html',
  styleUrl: './pager.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PagerComponent {
  /** Page demandée (ramenée à la dernière page si elle la dépasse). */
  readonly page = input.required<number>();
  readonly total = input.required<number>();
  readonly perPage = input(LIST_PAGE_SIZE);
  /** Nom des éléments : singulier, pluriel. */
  readonly unit = input.required<readonly [string, string]>();
  /** Nom accessible de la navigation, ex. « Pages des réservations ». */
  readonly label = input('Pages');

  readonly pageChange = output<number>();

  protected readonly state = computed(() => {
    const pages = pagesFor(this.total(), this.perPage());
    const page = Math.min(Math.max(1, this.page()), pages);
    return {
      page,
      pages,
      items: pageItems(page, pages),
      range: pageRangeLabel(page, this.total(), this.perPage(), this.unit()),
    };
  });

  protected go(page: number): void {
    if (page !== this.state().page) {
      this.pageChange.emit(page);
    }
  }
}
