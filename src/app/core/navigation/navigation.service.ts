import { Injectable, computed, inject } from '@angular/core';
import { SessionService } from '../auth/session.service';
import { NAV_ITEMS, NavItem, homePath, visibleNavItems } from './nav-items';

/** Menu de la personne connectée, selon ses permissions. */
@Injectable({ providedIn: 'root' })
export class NavigationService {
  private readonly session = inject(SessionService);
  private readonly owned = computed<ReadonlySet<string>>(
    () => new Set(this.session.user()?.permissions ?? []),
  );

  readonly items = computed<readonly NavItem[]>(() => visibleNavItems(NAV_ITEMS, this.owned()));
  readonly home = computed(() => homePath(NAV_ITEMS, this.owned()));
}
