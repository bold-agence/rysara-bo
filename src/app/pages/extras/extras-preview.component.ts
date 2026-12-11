import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { extraPrice } from '../../core/extras/extra-form';
import { AdminExtra } from '../../core/extras/extras.model';

/**
 * Aperçu de la rubrique « Services & options » de l'étape 1 de la réservation du site
 * (rysara-front, booking-extras) : services en ligne seulement, dans l'ordre, avec les prix de
 * l'API. Sans cases à cocher ni total (choix validé : le montant vient du devis de l'API).
 *
 * Le nom passe à la ligne au lieu de chevaucher le prix ; sur un écran étroit, le prix passe sous
 * le nom (comme sur le site).
 */
@Component({
  selector: 'ry-extras-preview',
  templateUrl: './extras-preview.component.html',
  styleUrl: './extras-preview.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExtrasPreviewComponent {
  /** Tous les services, dans l'ordre : seuls ceux en ligne sont montrés. */
  readonly extras = input.required<readonly AdminExtra[]>();

  protected readonly items = computed(() =>
    this.extras()
      .filter((extra) => extra.isPublished)
      .map((extra) => ({
        id: extra.id,
        name: extra.nameFr,
        description: extra.descriptionFr,
        price: extraPrice(extra),
      })),
  );
}
