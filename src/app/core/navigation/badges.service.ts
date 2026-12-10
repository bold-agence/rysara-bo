import { HttpClient } from '@angular/common/http';
import { DestroyRef, Injectable, computed, effect, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { SessionService } from '../auth/session.service';
import { BadgeKey } from './nav-items';
import { NavigationService } from './navigation.service';

/** Compteurs des pastilles ; null sans la permission du module. */
export type Badges = Readonly<Record<BadgeKey, number | null>>;

/** Intervalle de mise à jour des pastilles, tant que l'onglet est visible. */
export const BADGES_REFRESH_MS = 60_000;

/**
 * Pastilles du menu (`GET /admin/badges`) : chargées à la connexion, puis toutes les minutes quand
 * l'onglet est visible, et au retour sur l'onglet. Aucune requête si aucune entrée visible du menu
 * n'a de pastille.
 */
@Injectable({ providedIn: 'root' })
export class BadgesService {
  private readonly http = inject(HttpClient);
  private readonly session = inject(SessionService);
  private readonly navigation = inject(NavigationService);
  private readonly values = signal<Badges | null>(null);
  private readonly needed = computed(
    () => this.session.isAuthenticated() && this.navigation.items().some((item) => item.badge),
  );

  readonly badges = this.values.asReadonly();

  constructor() {
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void this.load();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    const timer = setInterval(onVisible, BADGES_REFRESH_MS);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    });
    effect(() => {
      if (this.needed()) {
        void this.load();
      } else {
        this.values.set(null);
      }
    });
  }

  /** Compteur d'une pastille (null : rien à afficher). */
  count(key: BadgeKey | undefined): number | null {
    return key ? (this.values()?.[key] ?? null) : null;
  }

  async load(): Promise<void> {
    if (!this.needed()) {
      return;
    }
    try {
      this.values.set(await firstValueFrom(this.http.get<Badges>('/admin/badges')));
    } catch {
      // Les pastilles sont secondaires : en cas d'échec, on garde les dernières valeurs.
    }
  }
}
