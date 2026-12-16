import {
  AnimationCallbackEvent,
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { EntryAction, EntryItem, NightDetail } from '../../core/availability/availability-view';
import { ConfirmDialogComponent } from '../../shared/confirm-dialog/confirm-dialog.component';
import { waitForDialogExit } from '../../shared/confirm-dialog/dialog-exit';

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
  // Retirée par le parent : le fondu de fermeture de la fenêtre va à son terme.
  host: { '(animate.leave)': 'leave($event)' },
})
export class NightDialogComponent {
  protected leave(event: AnimationCallbackEvent): void {
    waitForDialogExit(event);
  }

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
