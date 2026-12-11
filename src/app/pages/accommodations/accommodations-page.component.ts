import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  CATEGORY_LABELS,
  coverOf,
  moveInOrder,
  photoUrl,
  priceLabel,
  summaryLabel,
} from '../../core/accommodations/accommodation-labels';
import { AccommodationsApi } from '../../core/accommodations/accommodations-api';
import { AdminAccommodation } from '../../core/accommodations/accommodations.model';
import { SessionService } from '../../core/auth/session.service';
import { RuntimeConfigService } from '../../core/config/runtime-config.service';
import { toApiError } from '../../core/http/api-error';
import { ToastService } from '../../core/ui/toast.service';
import { ConfirmDialogComponent } from '../../shared/confirm-dialog/confirm-dialog.component';
import { PageHeaderComponent } from '../../shared/page-header/page-header.component';

/** Carte de la liste, prête à afficher. */
interface AccommodationCard {
  readonly id: number;
  readonly name: string;
  readonly category: string;
  readonly summary: string;
  readonly price: string;
  readonly image: string | null;
  readonly isPublished: boolean;
  readonly first: boolean;
  readonly last: boolean;
}

/**
 * Liste des hébergements, comme le template : une carte par hébergement (photo principale,
 * catégorie, nom, résumé, prix « dès … » de l'API), case « En ligne / Masqué » et lien
 * « Modifier ».
 *
 * - Ordre d'affichage (accommodations.content) : flèches ← / → sur chaque carte, enregistrées
 *   tout de suite (choix validé).
 * - Visibilité (accommodations.visibility) : masquer demande confirmation, car l'hébergement
 *   disparaît partout sur le site ; remettre en ligne est immédiat (choix validé).
 */
@Component({
  selector: 'ry-accommodations-page',
  imports: [RouterLink, PageHeaderComponent, ConfirmDialogComponent],
  templateUrl: './accommodations-page.component.html',
  styleUrl: './accommodations-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'fade page' },
})
export class AccommodationsPageComponent {
  private readonly api = inject(AccommodationsApi);
  private readonly session = inject(SessionService);
  private readonly toast = inject(ToastService);
  private readonly siteUrl = inject(RuntimeConfigService).config.siteUrl;

  protected readonly items = signal<readonly AdminAccommodation[] | null>(null);
  protected readonly loadError = signal<string | null>(null);
  protected readonly actionError = signal<string | null>(null);
  /** Une action en cours (ordre ou visibilité) : les autres boutons attendent sa réponse. */
  protected readonly busy = signal(false);
  /** Hébergement à masquer (fenêtre de confirmation ouverte). */
  protected readonly toHide = signal<AdminAccommodation | null>(null);
  protected readonly hideError = signal<string | null>(null);

  protected readonly canOrder = computed(() => this.session.can('accommodations.content'));
  protected readonly canPublish = computed(() => this.session.can('accommodations.visibility'));

  protected readonly cards = computed<readonly AccommodationCard[]>(() => {
    const items = this.items() ?? [];
    return items.map((item, index) => {
      const cover = coverOf(item.photos);
      return {
        id: item.id,
        name: item.nameFr,
        category: CATEGORY_LABELS[item.category],
        summary: summaryLabel(item),
        price: priceLabel(item),
        image: cover ? photoUrl(this.siteUrl, cover.path) : null,
        isPublished: item.isPublished,
        first: index === 0,
        last: index === items.length - 1,
      };
    });
  });

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.loadError.set(null);
    try {
      this.items.set(await this.api.list());
    } catch (error) {
      this.loadError.set(toApiError(error).message);
    }
  }

  // ── Ordre d'affichage

  protected async move(card: AccommodationCard, delta: -1 | 1): Promise<void> {
    const items = this.items();
    if (!items || this.busy()) {
      return;
    }
    const index = items.findIndex(({ id }) => id === card.id);
    const next = moveInOrder(items, index, delta);
    this.busy.set(true);
    this.actionError.set(null);
    // Affiché tout de suite ; remis comme avant si l'API refuse.
    this.items.set(next);
    try {
      this.items.set(await this.api.reorder(next.map(({ id }) => id)));
      this.toast.show(`${card.name} déplacé en position ${index + delta + 1}`);
    } catch (error) {
      this.items.set(items);
      this.actionError.set(toApiError(error).message);
    } finally {
      this.busy.set(false);
    }
  }

  // ── Visibilité

  protected toggle(card: AccommodationCard, event: Event): void {
    const item = this.items()?.find(({ id }) => id === card.id);
    if (!item) {
      return;
    }
    // La case garde l'état enregistré : elle ne change qu'avec la réponse de l'API.
    (event.target as HTMLInputElement).checked = item.isPublished;
    if (item.isPublished) {
      this.hideError.set(null);
      this.toHide.set(item);
    } else {
      void this.publish(item, true);
    }
  }

  protected async confirmHide(): Promise<void> {
    const item = this.toHide();
    if (item && (await this.publish(item, false))) {
      this.toHide.set(null);
    }
  }

  protected closeHide(): void {
    if (!this.busy()) {
      this.toHide.set(null);
    }
  }

  /** Change la visibilité ; vrai si l'API l'a acceptée. */
  private async publish(item: AdminAccommodation, isPublished: boolean): Promise<boolean> {
    if (this.busy()) {
      return false;
    }
    this.busy.set(true);
    this.actionError.set(null);
    this.hideError.set(null);
    try {
      const updated = await this.api.setVisibility(item.id, isPublished);
      this.items.update((items) =>
        (items ?? []).map((candidate) => (candidate.id === updated.id ? updated : candidate)),
      );
      this.toast.show(
        isPublished ? `${item.nameFr} de nouveau en ligne` : `${item.nameFr} masqué du site`,
      );
      return true;
    } catch (error) {
      const message = toApiError(error).message;
      if (isPublished) {
        this.actionError.set(`${item.nameFr} : ${message}`);
      } else {
        this.hideError.set(message);
      }
      return false;
    } finally {
      this.busy.set(false);
    }
  }
}
