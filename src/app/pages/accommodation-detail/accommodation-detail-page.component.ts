import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  AccommodationDraft,
  AmenityDraft,
  ContentField,
  DRAFT_PARTS,
  DraftErrors,
  DraftPart,
  LIMITS,
  Lang,
  PACKAGE_FIELDS,
  PACKAGE_LABELS,
  PhotoDraft,
  PricingField,
  TEXT_LIMITS,
  TextKey,
  changedParts,
  digitsOnly,
  rebaseDraft,
  toDraft,
  validateDraft,
} from '../../core/accommodations/accommodation-draft';
import {
  CATEGORY_LABELS,
  RENTAL_LABELS,
  publicPageUrl,
} from '../../core/accommodations/accommodation-labels';
import {
  failureFieldErrors,
  failureMessage,
  saveDraft,
} from '../../core/accommodations/accommodation-save';
import { AccommodationsApi } from '../../core/accommodations/accommodations-api';
import { AdminAccommodation } from '../../core/accommodations/accommodations.model';
import { IconOption, iconOptions } from '../../core/accommodations/icon-options';
import { SessionService } from '../../core/auth/session.service';
import { RuntimeConfigService } from '../../core/config/runtime-config.service';
import { toApiError } from '../../core/http/api-error';
import { fieldErrorMessage } from '../../core/http/error-messages';
import { LeaveGuarded } from '../../core/navigation/unsaved-changes.guard';
import { ToastService } from '../../core/ui/toast.service';
import { ConfirmDialogComponent } from '../../shared/confirm-dialog/confirm-dialog.component';
import { PageHeaderComponent } from '../../shared/page-header/page-header.component';
import { AmenityListComponent } from './amenity-list.component';
import { PhotoGridComponent } from './photo-grid.component';
import { FadeInDirective } from '../../shared/motion/fade-in.directive';
import { TabInkDirective } from '../../shared/motion/tab-ink.directive';
import { DetailSkeletonComponent } from '../../shared/skeleton/detail-skeleton.component';

/** Libellés des champs de texte, par langue (comme le template). */
const TEXT_LABELS: Readonly<Record<Lang, Readonly<Record<TextKey, string>>>> = {
  Fr: {
    name: 'Nom affiché',
    intro: 'Introduction (en haut de la fiche)',
    description: 'Description',
    view: 'Vue',
    bed: 'Lit / chambres',
  },
  En: {
    name: 'Name (English)',
    intro: 'Introduction (English)',
    description: 'Description (English)',
    view: 'View (English)',
    bed: 'Bed / bedrooms (English)',
  },
};

/** Titre de chaque partie, pour le message d'un enregistrement incomplet. */
const PART_TITLES: Readonly<Record<DraftPart, string>> = {
  content: 'textes',
  amenities: 'équipements',
  pricing: 'tarifs',
  photos: 'photos',
};

/** Choix d'une liste de nombres, de `min` à `max`. */
function range(min: number, max: number): number[] {
  return Array.from({ length: max - min + 1 }, (_, index) => min + index);
}

/**
 * Fiche d'un hébergement, comme le template : textes FR/EN et équipements (carte principale),
 * tarifs et caractéristiques (colonne de droite), photos, et barre noire « Annuler /
 * Enregistrer » en bas de l'écran.
 *
 * - Chaque partie suit son droit : textes, équipements et photos (accommodations.content), prix,
 *   stock et capacités (accommodations.pricing). Sans le droit, la partie est en lecture seule.
 * - Une seule barre enregistre tout (choix validé) : chaque partie modifiée part par sa route de
 *   l'API ; si l'une est refusée, elle seule reste « non enregistrée », avec l'erreur sous le
 *   champ, et les autres sont enregistrées.
 * - « Annuler » défait toutes les modifications non enregistrées, photos comprises.
 * - Quitter la fiche avec des modifications non enregistrées demande confirmation.
 */
@Component({
  selector: 'ry-accommodation-detail-page',
  imports: [
    RouterLink,
    PageHeaderComponent,
    ConfirmDialogComponent,
    AmenityListComponent,
    PhotoGridComponent,
    TabInkDirective,
    FadeInDirective,
    DetailSkeletonComponent,
  ],
  templateUrl: './accommodation-detail-page.component.html',
  styleUrl: './accommodation-detail-page.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'page' },
})
export class AccommodationDetailPageComponent implements LeaveGuarded {
  private readonly api = inject(AccommodationsApi);
  private readonly session = inject(SessionService);
  private readonly toast = inject(ToastService);
  protected readonly siteUrl = inject(RuntimeConfigService).config.siteUrl;

  /** Identifiant de l'adresse (`/accommodations/:id`). */
  readonly id = input.required<string>();

  protected readonly source = signal<AdminAccommodation | null>(null);
  protected readonly saved = signal<AccommodationDraft | null>(null);
  protected readonly draft = signal<AccommodationDraft | null>(null);
  protected readonly loadError = signal<string | null>(null);
  protected readonly notFound = signal(false);

  protected readonly lang = signal<Lang>('Fr');
  protected readonly saving = signal(false);
  protected readonly errors = signal<DraftErrors>({});
  /** Phrase d'une partie refusée par l'API, en tête de sa carte. */
  protected readonly partErrors = signal<Partial<Record<DraftPart, string>>>({});
  /** Résultat du dernier enregistrement, dans la barre. */
  protected readonly notice = signal<string | null>(null);

  protected readonly icons = signal<readonly IconOption[] | null>(null);
  protected readonly iconsError = signal<string | null>(null);

  protected readonly leaving = signal(false);
  private leaveAnswer: ((leave: boolean) => void) | null = null;

  protected readonly canContent = computed(() => this.session.can('accommodations.content'));
  protected readonly canPricing = computed(() => this.session.can('accommodations.pricing'));
  protected readonly canEdit = computed(() => this.canContent() || this.canPricing());
  /** Champs modifiables : avec le droit, et pas pendant l'envoi. */
  protected readonly contentEditable = computed(() => this.canContent() && !this.saving());
  protected readonly pricingEditable = computed(() => this.canPricing() && !this.saving());

  private readonly textKeys = Object.keys(TEXT_LIMITS) as TextKey[];
  protected readonly textLimits = TEXT_LIMITS;
  protected readonly packageFields = PACKAGE_FIELDS;
  protected readonly packageLabels = PACKAGE_LABELS;
  protected readonly stockChoices = range(1, LIMITS.roomStockMax);
  protected readonly adultChoices = range(1, LIMITS.maxGuests);
  protected readonly childChoices = range(0, LIMITS.maxGuests);

  protected readonly labels = computed(() => TEXT_LABELS[this.lang()]);
  /** Nom, introduction et description de la langue de l'onglet. */
  protected readonly mainTexts = computed(() => {
    const lang = this.lang();
    const content = this.draft()?.content;
    return (['name', 'intro', 'description'] as const).map((key) => {
      const field: ContentField = `${key}${lang}`;
      return {
        key,
        field,
        label: TEXT_LABELS[lang][key],
        max: TEXT_LIMITS[key],
        rows: key === 'intro' ? 3 : key === 'description' ? 5 : 0,
        value: content?.[field] ?? '',
      };
    });
  });
  protected readonly category = computed(() => {
    const source = this.source();
    return source ? CATEGORY_LABELS[source.category] : '';
  });
  protected readonly rental = computed(() => {
    const source = this.source();
    return source ? RENTAL_LABELS[source.category] : '';
  });
  protected readonly isStudio = computed(() => this.source()?.category === 'STUDIO');
  protected readonly title = computed(() => this.source()?.nameFr || 'Sans nom');
  protected readonly pageUrl = computed(() => {
    const source = this.source();
    return source?.isPublished ? publicPageUrl(this.siteUrl, source.slug) : null;
  });

  /** Parties modifiées que la personne a le droit d'enregistrer. */
  protected readonly dirtyParts = computed<readonly DraftPart[]>(() => {
    const saved = this.saved();
    const draft = this.draft();
    if (!saved || !draft) {
      return [];
    }
    return changedParts(saved, draft).filter((part) => this.canSavePart(part));
  });
  protected readonly clean = computed(() => this.dirtyParts().length === 0);
  protected readonly status = computed(() => {
    if (this.saving()) {
      return 'Enregistrement…';
    }
    const notice = this.notice();
    if (notice) {
      return notice;
    }
    return this.clean() ? 'Aucune modification' : 'Modifications non enregistrées';
  });

  /** Onglets qui portent une erreur (pastille à côté du nom de la langue). */
  protected readonly langErrors = computed(() => {
    const keys = Object.keys(this.errors());
    const has = (lang: Lang) =>
      keys.some(
        (key) =>
          this.textKeys.some((text) => key === `${text}${lang}`) ||
          (key.startsWith('amenities.') && key.endsWith(`label${lang}`)),
      );
    return { Fr: has('Fr'), En: has('En') };
  });

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.load(id));
    });
    void this.loadIcons();
  }

  protected async load(id: string): Promise<void> {
    this.loadError.set(null);
    this.notFound.set(false);
    const number = Number(id);
    if (!Number.isInteger(number) || number < 1) {
      this.notFound.set(true);
      return;
    }
    try {
      this.reset(await this.api.get(number));
    } catch (error) {
      const apiError = toApiError(error);
      if (apiError.code === 'ACCOMMODATION_NOT_FOUND' || apiError.status === 404) {
        this.notFound.set(true);
      } else {
        this.loadError.set(apiError.message);
      }
    }
  }

  protected async loadIcons(): Promise<void> {
    this.iconsError.set(null);
    try {
      this.icons.set(iconOptions(await this.api.icons()));
    } catch (error) {
      this.iconsError.set(toApiError(error).message);
    }
  }

  private reset(accommodation: AdminAccommodation): void {
    const draft = toDraft(accommodation);
    this.source.set(accommodation);
    this.saved.set(draft);
    this.draft.set(draft);
    this.errors.set({});
    this.partErrors.set({});
    this.notice.set(null);
  }

  private canSavePart(part: DraftPart): boolean {
    return part === 'pricing' ? this.canPricing() : this.canContent();
  }

  // ── Saisie

  protected error(key: string): string | null {
    const code = this.errors()[key];
    return code ? fieldErrorMessage(code) : null;
  }

  protected text(key: TextKey): string {
    return this.draft()?.content[`${key}${this.lang()}`] ?? '';
  }

  protected textField(key: TextKey): ContentField {
    return `${key}${this.lang()}`;
  }

  protected setContent(field: ContentField, event: Event): void {
    const raw = (event.target as HTMLInputElement).value;
    const value = field === 'surfaceArea' ? digitsOnly(raw) : raw;
    this.edit((draft) => ({ ...draft, content: { ...draft.content, [field]: value } }));
    if (field === 'surfaceArea') {
      (event.target as HTMLInputElement).value = value;
    }
  }

  protected setPricing(field: PricingField, event: Event): void {
    const target = event.target as HTMLInputElement | HTMLSelectElement;
    const value = digitsOnly(target.value);
    this.edit((draft) => ({ ...draft, pricing: { ...draft.pricing, [field]: value } }));
    if (target instanceof HTMLInputElement) {
      target.value = value;
    }
  }

  protected setAmenities(amenities: AmenityDraft[]): void {
    this.edit((draft) => ({ ...draft, amenities }));
  }

  protected setPhotos(photos: PhotoDraft[]): void {
    this.edit((draft) => ({ ...draft, photos }));
  }

  private edit(change: (draft: AccommodationDraft) => AccommodationDraft): void {
    const draft = this.draft();
    if (draft) {
      this.draft.set(change(draft));
      this.notice.set(null);
    }
  }

  // ── Barre « Annuler / Enregistrer »

  protected cancel(): void {
    this.draft.set(this.saved());
    this.errors.set({});
    this.partErrors.set({});
    this.notice.set(null);
  }

  protected async save(): Promise<void> {
    const source = this.source();
    const draft = this.draft();
    const parts = this.dirtyParts();
    if (!source || !draft || !parts.length || this.saving()) {
      return;
    }
    const invalid = validateDraft(draft, source.category, parts);
    if (Object.keys(invalid).length) {
      this.showErrors(invalid);
      this.partErrors.set({});
      this.notice.set('Corrigez les champs signalés.');
      return;
    }

    this.saving.set(true);
    this.errors.set({});
    this.partErrors.set({});
    this.notice.set(null);
    try {
      const outcome = await saveDraft(this.api, source, draft, parts);
      const saved = toDraft(outcome.accommodation);
      const failed = new Set(outcome.failures.keys());
      // Pendant l'envoi la saisie est bloquée : le brouillon est encore celui envoyé.
      this.source.set(outcome.accommodation);
      this.saved.set(saved);
      this.draft.set(rebaseDraft(saved, draft, failed));

      if (!failed.size) {
        this.toast.show('Modifications enregistrées');
        return;
      }
      let errors: DraftErrors = {};
      const messages: Partial<Record<DraftPart, string>> = {};
      for (const [part, failure] of outcome.failures) {
        errors = { ...errors, ...failureFieldErrors(part, failure) };
        messages[part] = failureMessage(part, failure);
      }
      this.showErrors(errors);
      this.partErrors.set(messages);
      const titles = DRAFT_PARTS.filter((part) => failed.has(part)).map(
        (part) => PART_TITLES[part],
      );
      this.notice.set(
        failed.size === parts.length
          ? 'Rien n’a été enregistré : voyez les messages ci-dessus.'
          : `Enregistré, sauf : ${titles.join(', ')}.`,
      );
    } finally {
      this.saving.set(false);
    }
  }

  /** Affiche les erreurs ; si la langue de l'onglet n'en a pas, ouvre l'autre onglet. */
  private showErrors(errors: DraftErrors): void {
    this.errors.set(errors);
    const byLang = this.langErrors();
    const current = this.lang();
    const other: Lang = current === 'Fr' ? 'En' : 'Fr';
    if (!byLang[current] && byLang[other]) {
      this.lang.set(other);
    }
  }

  // ── Quitter la fiche

  canLeave(): boolean | Promise<boolean> {
    if (this.clean()) {
      return true;
    }
    this.leaveAnswer?.(false);
    this.leaving.set(true);
    return new Promise<boolean>((resolve) => (this.leaveAnswer = resolve));
  }

  protected answerLeave(leave: boolean): void {
    this.leaving.set(false);
    this.leaveAnswer?.(leave);
    this.leaveAnswer = null;
  }
}
