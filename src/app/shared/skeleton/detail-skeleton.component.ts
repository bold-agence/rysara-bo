import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Squelette d'une fiche pendant son chargement (réservation, message, utilisateur, hébergement) :
 * en-tête, carte principale et carte de côté, aux mêmes marges et colonnes que les fiches (classes
 * `.columns`, `.main-column`, `.card` de styles.css), barres grises à la place du texte. La fiche
 * remplace le squelette d'un bloc : rien de ce qui reste à l'écran ne bouge (CLS 0). Le texte
 * `label` est lu par les lecteurs d'écran ; le squelette, lui, est masqué.
 */
@Component({
  selector: 'ry-detail-skeleton',
  templateUrl: './detail-skeleton.component.html',
  styleUrl: './detail-skeleton.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DetailSkeletonComponent {
  /** Annonce pour les lecteurs d'écran (« Chargement de la réservation… »). */
  readonly label = input.required<string>();
  /** En-tête (surtitre et titre) ; faux quand l'écran affiche déjà le sien (Paramètres). */
  readonly header = input(true);

  protected readonly mainLines = [0, 1, 2, 3, 4, 5];
  protected readonly sideLines = [0, 1, 2];
}
