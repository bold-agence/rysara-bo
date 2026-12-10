import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * En-tête d'un écran du back-office, comme le template : surtitre (`.lbl`), titre (`.h1`), filet
 * sous l'en-tête, et à droite les actions éventuelles (contenu projeté).
 */
@Component({
  selector: 'ry-page-header',
  templateUrl: './page-header.component.html',
  styleUrl: './page-header.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageHeaderComponent {
  readonly label = input.required<string>();
  readonly heading = input.required<string>();
}
