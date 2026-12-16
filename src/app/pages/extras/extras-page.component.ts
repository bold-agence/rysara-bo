import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { map } from 'rxjs';
import { moveInOrder } from '../../core/accommodations/accommodation-labels';
import {
  EXTRA_LIMITS,
  ExtrasView,
  extraPrice,
  viewFromParams,
  viewToParams,
} from '../../core/extras/extra-form';
import { ExtrasApi } from '../../core/extras/extras-api';
import { LIST_PAGE_SIZE, pageFromParam, pagesFor } from '../../core/format/page-items';
import { AdminExtra } from '../../core/extras/extras.model';
import { toApiError } from '../../core/http/api-error';
import { ToastService } from '../../core/ui/toast.service';
import { ConfirmDialogComponent } from '../../shared/confirm-dialog/confirm-dialog.component';
import { PageHeaderComponent } from '../../shared/page-header/page-header.component';
import { PagerComponent } from '../../shared/pager/pager.component';
import { ExtraFormDialogComponent, ExtraSaved } from './extra-form-dialog.component';
import { ExtrasPreviewComponent } from './extras-preview.component';
import { SKELETON_ROWS } from '../../core/ui/skeleton';
import { FadeInDirective } from '../../shared/motion/fade-in.directive';
import { TabInkDirective } from '../../shared/motion/tab-ink.directive';

/** Fenêtre de suppression : d'abord la confirmation, puis le refus de l'API s'il arrive. */
interface RemovalState {
  readonly extra: AdminExtra;
  /** Vrai : l'API a refusé (le service figure dans des réservations). */
  readonly inUse: boolean;
}

/**
 * Écran « Services » du template, en deux onglets (choix validé, gardé dans l'adresse :
 * `?vue=apercu`) :
 * - « Services » : la liste pleine largeur, une ligne par service (noms, précision, prix de
 *   l'API, case « En ligne », « Modifier », « Supprimer »), 10 par page (`?page=2`) ; flèches
 *   ↑ / ↓ d'ordre enregistrées tout de suite, d'une page à l'autre : monter le premier service
 *   d'une page l'envoie à la fin de la précédente (et inversement), la page suit le service et
 *   le focus reste sur sa flèche ;
 * - « Aperçu sur le site » : la rubrique de l'étape 1 de la réservation, sans total.
 *
 * Un service ajouté arrive masqué (défaut de l'API) ; « Supprimer » demande confirmation et, si
 * l'API refuse parce que le service figure dans des réservations, propose de le masquer.
 */
@Component({
  selector: 'ry-extras-page',
  imports: [
    PageHeaderComponent,
    ConfirmDialogComponent,
    ExtraFormDialogComponent,
    ExtrasPreviewComponent,
    PagerComponent,
    TabInkDirective,
    FadeInDirective,
  ],
  templateUrl: './extras-page.component.html',
  styleUrl: './extras-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'page' },
})
export class ExtrasPageComponent {
  private readonly api = inject(ExtrasApi);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly injector = inject(Injector);

  protected readonly view = toSignal(this.route.queryParams.pipe(map(viewFromParams)), {
    initialValue: 'list' as ExtrasView,
  });
  private readonly requestedPage = toSignal(
    this.route.queryParams.pipe(map((params) => pageFromParam(params['page']))),
    { initialValue: 1 },
  );

  protected readonly items = signal<readonly AdminExtra[] | null>(null);
  protected readonly skeletonRows = SKELETON_ROWS;
  protected readonly loadError = signal<string | null>(null);
  protected readonly actionError = signal<string | null>(null);
  /** Une action en cours (ordre, visibilité, suppression) : les autres attendent sa réponse. */
  protected readonly busy = signal(false);

  /** Fenêtre d'ajout (null dans `editing`) ou de modification ; undefined : fermée. */
  protected readonly editing = signal<AdminExtra | null | undefined>(undefined);
  protected readonly removal = signal<RemovalState | null>(null);
  protected readonly removalError = signal<string | null>(null);

  protected readonly full = computed(() => (this.items()?.length ?? 0) >= EXTRA_LIMITS.maxExtras);
  protected readonly maxExtras = EXTRA_LIMITS.maxExtras;

  protected readonly pagerUnit = ['service', 'services'] as const;
  protected readonly total = computed(() => this.items()?.length ?? 0);
  /** Page affichée (ramenée à la dernière si l'adresse va plus loin). */
  protected readonly page = computed(() =>
    Math.min(this.requestedPage(), pagesFor(this.total(), LIST_PAGE_SIZE)),
  );
  /** Lignes de la page ; premier et dernier comptés sur toute la liste (ordre global). */
  protected readonly rows = computed(() => {
    const items = this.items() ?? [];
    const start = (this.page() - 1) * LIST_PAGE_SIZE;
    return items.slice(start, start + LIST_PAGE_SIZE).map((extra, offset) => ({
      extra,
      price: extraPrice(extra),
      first: start + offset === 0,
      last: start + offset === items.length - 1,
    }));
  });
  protected readonly onlineCount = computed(
    () => (this.items() ?? []).filter((extra) => extra.isPublished).length,
  );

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

  protected goToPage(page: number): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { page: page > 1 ? page : null },
      queryParamsHandling: 'merge',
    });
  }

  /** Page où se trouve la position `index` (0 = premier service). */
  private pageOf(index: number): number {
    return Math.floor(index / LIST_PAGE_SIZE) + 1;
  }

  protected show(view: ExtrasView): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: viewToParams(view),
      queryParamsHandling: 'merge',
    });
  }

  // ── Ajout et modification

  protected openNew(): void {
    this.editing.set(null);
  }

  protected openEdit(extra: AdminExtra): void {
    this.editing.set(extra);
  }

  protected closeForm(): void {
    this.editing.set(undefined);
  }

  protected onSaved({ extra, created }: ExtraSaved): void {
    this.editing.set(undefined);
    if (created) {
      this.items.update((items) => [...(items ?? []), extra]);
      // Ajouté en fin de liste : sa page s'affiche.
      this.goToPage(this.pageOf(this.total() - 1));
      this.toast.show(
        `Service « ${extra.nameFr} » ajouté, masqué : cochez « En ligne » pour l'afficher sur le site`,
      );
    } else {
      this.replace(extra);
      this.toast.show('Service mis à jour');
    }
  }

  // ── Ordre

  protected async move(extra: AdminExtra, delta: -1 | 1): Promise<void> {
    const items = this.items();
    if (!items || this.busy()) {
      return;
    }
    const index = items.findIndex(({ id }) => id === extra.id);
    const next = moveInOrder(items, index, delta);
    const target = this.pageOf(index + delta);
    this.busy.set(true);
    this.actionError.set(null);
    this.items.set(next);
    if (target !== this.page()) {
      // Changement de page : la page suit le service.
      this.goToPage(target);
    }
    try {
      this.items.set(await this.api.reorder(next.map(({ id }) => id)));
      this.toast.show(`${extra.nameFr} déplacé en position ${index + delta + 1}`);
    } catch (error) {
      this.items.set(items);
      this.goToPage(this.pageOf(index));
      this.actionError.set(toApiError(error).message);
    } finally {
      this.busy.set(false);
      this.focusArrow(extra.id, delta);
    }
  }

  // ── Visibilité (immédiate)

  protected async toggle(extra: AdminExtra, event: Event): Promise<void> {
    // La case garde l'état enregistré : elle change avec la réponse de l'API.
    (event.target as HTMLInputElement).checked = extra.isPublished;
    if (this.busy()) {
      return;
    }
    const isPublished = !extra.isPublished;
    this.busy.set(true);
    this.actionError.set(null);
    try {
      this.replace(await this.api.setVisibility(extra.id, isPublished));
      this.toast.show(
        isPublished ? `${extra.nameFr} en ligne sur le site` : `${extra.nameFr} masqué du site`,
      );
    } catch (error) {
      this.actionError.set(`${extra.nameFr} : ${toApiError(error).message}`);
    } finally {
      this.busy.set(false);
    }
  }

  // ── Suppression

  protected askRemove(extra: AdminExtra): void {
    this.removalError.set(null);
    this.removal.set({ extra, inUse: false });
  }

  protected closeRemoval(): void {
    if (!this.busy()) {
      this.removal.set(null);
    }
  }

  /** Confirme la suppression, ou masque le service si l'API a refusé de le supprimer. */
  protected async confirmRemoval(): Promise<void> {
    const state = this.removal();
    if (!state || this.busy()) {
      return;
    }
    const { extra } = state;
    this.busy.set(true);
    this.removalError.set(null);
    try {
      if (state.inUse) {
        this.replace(await this.api.setVisibility(extra.id, false));
        this.toast.show(`${extra.nameFr} masqué du site`);
      } else {
        await this.api.remove(extra.id);
        this.items.update((items) => (items ?? []).filter(({ id }) => id !== extra.id));
        this.toast.show(`Service « ${extra.nameFr} » supprimé`);
      }
      this.removal.set(null);
    } catch (error) {
      const apiError = toApiError(error);
      if (apiError.code === 'EXTRA_IN_USE') {
        this.removal.set({ extra, inUse: true });
      } else {
        this.removalError.set(apiError.message);
      }
    } finally {
      this.busy.set(false);
    }
  }

  private replace(extra: AdminExtra): void {
    this.items.update((items) =>
      (items ?? []).map((candidate) => (candidate.id === extra.id ? extra : candidate)),
    );
  }

  /**
   * Après un déplacement (bouton grisé pendant l'envoi, ou ligne passée sur une autre page) : le
   * focus revient sur la même flèche du service, ou sur l'autre si elle est grisée (bout de liste).
   */
  private focusArrow(id: number, delta: -1 | 1): void {
    afterNextRender(
      () => {
        const arrows = [
          ...document.querySelectorAll<HTMLButtonElement>(`[data-extra-id="${id}"] .extra__arrow`),
        ];
        const [up, down] = arrows;
        const wanted = delta < 0 ? up : down;
        const other = delta < 0 ? down : up;
        (wanted && !wanted.disabled ? wanted : other)?.focus();
      },
      { injector: this.injector },
    );
  }
}
