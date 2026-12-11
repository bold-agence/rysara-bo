import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { EntryAction, EntryItem, NightDetail } from '../../core/availability/availability-view';
import { ConfirmDialogComponent } from '../../shared/confirm-dialog/confirm-dialog.component';

/**
 * Détail d'une nuit d'un hébergement, comme la fenêtre du template : chambres prises, résumé,
 * demandes en attente, réservations (liens vers leur fiche) et indisponibilités (modifiables),
 * puis « Rendre indisponible » et « + Nouvelle réservation ».
 */
@Component({
  selector: 'ry-night-dialog',
  imports: [RouterLink, ConfirmDialogComponent],
  templateUrl: './night-dialog.component.html',
  styleUrl: './night-dialog.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NightDialogComponent {
  readonly detail = input.required<NightDetail>();

  readonly dismissed = output<void>();
  readonly opened = output<EntryAction>();
  /** « Chambres prises par type pour cette nuit ». */
  readonly tune = output<void>();
  readonly block = output<void>();
  readonly create = output<void>();

  protected reference(item: EntryItem): string | null {
    return item.open?.kind === 'reservation' ? item.open.reference : null;
  }
}
