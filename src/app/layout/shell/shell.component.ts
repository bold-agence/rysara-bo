import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { SessionService } from '../../core/auth/session.service';
import { RuntimeConfigService } from '../../core/config/runtime-config.service';
import { BadgesService } from '../../core/navigation/badges.service';
import { NavigationService } from '../../core/navigation/navigation.service';

/**
 * Cadre des écrans du back-office, comme le template : barre latérale noire à partir de 900 px,
 * barre du haut et menu dépliant en dessous. Le menu ne montre que les écrans permis ; les
 * pastilles viennent de `GET /admin/badges`.
 */
@Component({
  selector: 'ry-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './shell.component.html',
  styleUrl: './shell.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'closeMenu()' },
})
export class ShellComponent {
  protected readonly session = inject(SessionService);
  protected readonly navigation = inject(NavigationService);
  protected readonly badges = inject(BadgesService);
  protected readonly siteUrl = `${inject(RuntimeConfigService).config.siteUrl}/`;
  protected readonly menuOpen = signal(false);

  /** Écran « Réservations » visible : la barre du haut montre alors ses demandes à traiter. */
  protected readonly reservationsItem = () =>
    this.navigation.items().find((item) => item.badge === 'pendingReservations') ?? null;

  constructor() {
    inject(Router)
      .events.pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe(() => this.menuOpen.set(false));
  }

  protected toggleMenu(): void {
    this.menuOpen.update((open) => !open);
  }

  /**
   * Échap, ou clic sur un lien du menu : fermé tout de suite, sans attendre l'écran suivant (la
   * page remonterait d'un coup à son arrivée, un décalage de mise en page).
   */
  protected closeMenu(): void {
    this.menuOpen.set(false);
  }

  protected focusMain(main: HTMLElement): void {
    main.focus();
  }

  protected logout(): void {
    void this.session.logout();
  }
}
