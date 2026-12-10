import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PageHeaderComponent } from '../../shared/page-header/page-header.component';

/**
 * Accès refusé : écran demandé sans la permission nécessaire (affiché à l'adresse demandée).
 * L'API refuse de toute façon les données de cet écran.
 */
@Component({
  selector: 'ry-forbidden-page',
  imports: [RouterLink, PageHeaderComponent],
  templateUrl: './forbidden-page.component.html',
  styleUrl: './forbidden-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'fade page' },
})
export class ForbiddenPageComponent {}
