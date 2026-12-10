import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PageHeaderComponent } from '../../shared/page-header/page-header.component';

/** Page introuvable : adresse qui ne correspond à aucun écran du back-office. */
@Component({
  selector: 'ry-not-found-page',
  imports: [RouterLink, PageHeaderComponent],
  templateUrl: './not-found-page.component.html',
  styleUrl: './not-found-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'fade page' },
})
export class NotFoundPageComponent {}
