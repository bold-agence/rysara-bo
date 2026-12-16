import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { panelFilterCount } from '../../core/format/filter-chip';
import { toApiError } from '../../core/http/api-error';
import {
  EMPTY_FILTERS,
  MessageFilters,
  SEARCH_MAX_LENGTH,
  filterChips,
  filtersFromParams,
  filtersToParams,
  filtersToQuery,
  hasFilters,
  resultsLabel,
  withFilter,
  withoutFilter,
} from '../../core/messages/message-filters';
import {
  SUBJECTS,
  SUBJECT_LABELS,
  receivedLabel,
  unreadLabel,
} from '../../core/messages/message-labels';
import { MessageListStateService } from '../../core/messages/message-list-state.service';
import { MessagesApi } from '../../core/messages/messages-api';
import { MessageList, MessageSubject } from '../../core/messages/messages.model';
import { FilterChipsComponent } from '../../shared/filter-chips/filter-chips.component';
import { PageHeaderComponent } from '../../shared/page-header/page-header.component';
import { PagerComponent } from '../../shared/pager/pager.component';
import { SKELETON_ROWS } from '../../core/ui/skeleton';
import { FadeInDirective } from '../../shared/motion/fade-in.directive';
import { TabInkDirective } from '../../shared/motion/tab-ink.directive';

/** Attente après la dernière lettre tapée avant de chercher. */
const SEARCH_DELAY_MS = 400;

/**
 * Liste des messages du formulaire de contact, comme l'écran « Messages » du template : « N non
 * lus » dans l'en-tête, onglets Boîte de réception / Archivés avec leurs nombres, lignes vers le
 * message (point noir et nom en gras : non lu ; « Répondu »), pages de 10. Ajout validé : une barre
 * sous les onglets (recherche, sujet, non lus seulement).
 *
 * Les filtres vivent dans l'adresse ; la liste est redemandée à l'API à chaque changement, les
 * lignes précédentes restant affichées pendant le chargement.
 */
@Component({
  selector: 'ry-messages-page',
  imports: [
    RouterLink,
    PageHeaderComponent,
    FilterChipsComponent,
    PagerComponent,
    TabInkDirective,
    FadeInDirective,
  ],
  templateUrl: './messages-page.component.html',
  styleUrl: './messages-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'page' },
})
export class MessagesPageComponent {
  private readonly api = inject(MessagesApi);
  private readonly listState = inject(MessageListStateService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly filters = toSignal(this.route.queryParams.pipe(map(filtersFromParams)), {
    initialValue: EMPTY_FILTERS,
  });

  protected readonly list = signal<MessageList | null>(null);
  /** Dossier de la liste affichée : à chaque changement, la liste apparaît en fondu. */
  protected readonly shownFolder = signal<boolean | null>(null);
  protected readonly skeletonRows = SKELETON_ROWS;
  protected readonly listError = signal<string | null>(null);
  protected readonly loading = signal(false);

  protected readonly searchMaxLength = SEARCH_MAX_LENGTH;
  protected readonly subjects = SUBJECTS.map((value) => ({ value, label: SUBJECT_LABELS[value] }));
  protected readonly hasFilters = computed(() => hasFilters(this.filters()));

  protected readonly unreadLabel = computed(() => {
    const counts = this.list()?.counts;
    return counts ? unreadLabel(counts.unread) : '';
  });

  protected readonly tabs = computed(() => {
    const counts = this.list()?.counts;
    const archived = this.filters().archived;
    return [
      { archived: false, label: 'Boîte de réception', count: counts?.inbox, on: !archived },
      { archived: true, label: 'Archivés', count: counts?.archived, on: archived },
    ];
  });

  protected readonly rows = computed(() => {
    const now = new Date();
    return (this.list()?.items ?? []).map((item) => ({
      id: item.id,
      link: ['/messages', item.id],
      name: item.fullName,
      email: item.email,
      subject: item.subjectLabel,
      excerpt: item.excerpt,
      received: receivedLabel(item.receivedAt, now),
      unread: !item.isRead,
      replied: !!item.repliedAt,
    }));
  });

  protected readonly results = computed(() => {
    const list = this.list();
    return list && this.hasFilters() ? resultsLabel(list.total) : null;
  });

  protected readonly chips = computed(() => filterChips(this.filters()));
  /** Filtres du panneau actifs (« Filtres (2) ») ; la recherche est à part. */
  protected readonly filterCount = computed(() => panelFilterCount(this.chips()));
  /** Panneau des filtres : replié par défaut. */
  protected readonly panelOpen = signal(false);
  protected readonly pagerUnit = ['message', 'messages'] as const;

  protected readonly emptyText = computed(() => {
    if (this.hasFilters()) {
      return 'Aucun message ne correspond à ces filtres.';
    }
    return this.filters().archived
      ? 'Aucun message archivé.'
      : 'Aucun message. Les messages du formulaire de contact du site arrivent ici.';
  });

  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  private sequence = 0;

  constructor() {
    effect(() => {
      const filters = this.filters();
      untracked(() => void this.load(filters));
    });
    inject(DestroyRef).onDestroy(() => this.clearSearchTimer());
  }

  protected async load(filters: MessageFilters = this.filters()): Promise<void> {
    const sequence = ++this.sequence;
    this.loading.set(true);
    try {
      const list = await this.api.list(filtersToQuery(filters));
      if (sequence !== this.sequence) {
        return;
      }
      this.list.set(list);
      this.shownFolder.set(filters.archived);
      this.listError.set(null);
      this.listState.remember({
        ids: list.items.map(({ id }) => id),
        archived: filters.archived,
        params: filtersToParams(filters),
      });
    } catch (error) {
      if (sequence === this.sequence) {
        this.listError.set(toApiError(error).message);
      }
    } finally {
      if (sequence === this.sequence) {
        this.loading.set(false);
      }
    }
  }

  /** Changer de dossier garde la recherche, le sujet et « non lus seulement ». */
  protected setFolder(archived: boolean): void {
    if (archived !== this.filters().archived) {
      this.apply(withFilter(this.filters(), { archived }));
    }
  }

  protected setSubject(value: string): void {
    const subject = SUBJECTS.find((item) => item === value) ?? null;
    this.apply(withFilter(this.filters(), { subject: subject as MessageSubject | null }));
  }

  protected setUnreadOnly(unreadOnly: boolean): void {
    this.apply(withFilter(this.filters(), { unreadOnly }));
  }

  /** Recherche : 400 ms après la dernière lettre (sans empiler l'historique). */
  protected search(value: string, immediate = false): void {
    this.clearSearchTimer();
    const q = value.trim().slice(0, SEARCH_MAX_LENGTH);
    if (q === this.filters().q) {
      return;
    }
    const run = () => this.apply(withFilter(this.filters(), { q }), true);
    if (immediate) {
      run();
    } else {
      this.searchTimer = setTimeout(run, SEARCH_DELAY_MS);
    }
  }

  protected removeFilter(key: string): void {
    if (key === 'q') {
      this.clearSearchTimer();
    }
    this.apply(withoutFilter(this.filters(), key));
  }

  protected clearFilters(): void {
    this.clearSearchTimer();
    this.apply({ ...EMPTY_FILTERS, archived: this.filters().archived });
  }

  protected goToPage(page: number): void {
    this.apply({ ...this.filters(), page });
    window.scrollTo({ top: 0 });
  }

  private apply(filters: MessageFilters, replaceUrl = false): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: filtersToParams(filters),
      replaceUrl,
    });
  }

  private clearSearchTimer(): void {
    if (this.searchTimer !== null) {
      clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }
  }
}
