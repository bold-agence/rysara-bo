import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import {
  AmenityDraft,
  DraftErrors,
  LIMITS,
  Lang,
} from '../../core/accommodations/accommodation-draft';
import { FALLBACK_ICON } from '../../core/accommodations/accommodation-labels';
import { IconShape } from '../../core/accommodations/icon-shapes';
import { IconOption } from '../../core/accommodations/icon-options';
import { fieldErrorMessage } from '../../core/http/error-messages';

/** Clés des équipements ajoutés (pas encore enregistrés). */
let nextKey = 0;

/** Ligne affichée : libellé de la langue choisie, icône à dessiner, erreur éventuelle. */
interface AmenityRow {
  readonly key: string;
  readonly label: string;
  readonly icon: string | null;
  readonly shapes: readonly IconShape[];
  readonly error: string | null;
}

/**
 * « Équipements & services » de la fiche, comme le template : une ligne par équipement (icône,
 * libellé de la langue de l'onglet, croix pour retirer), choix de l'icône dans le catalogue de
 * l'API, champ d'ajout. L'API lie les libellés français et anglais d'un équipement : l'ajout
 * demande donc les deux. Sans icône choisie, le site affiche son icône générique.
 */
@Component({
  selector: 'ry-amenity-list',
  imports: [NgTemplateOutlet],
  templateUrl: './amenity-list.component.html',
  styleUrl: './amenity-list.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AmenityListComponent {
  readonly amenities = input.required<readonly AmenityDraft[]>();
  readonly lang = input.required<Lang>();
  /** Catalogue des icônes ; null tant qu'il n'est pas chargé. */
  readonly icons = input<readonly IconOption[] | null>(null);
  readonly iconsError = input<string | null>(null);
  readonly editable = input(false);
  readonly errors = input<DraftErrors>({});

  readonly amenitiesChange = output<AmenityDraft[]>();
  readonly retryIcons = output<void>();

  protected readonly openKey = signal<string | null>(null);
  protected readonly newFr = signal('');
  protected readonly newEn = signal('');
  protected readonly addErrors = signal<{ labelFr: string | null; labelEn: string | null }>({
    labelFr: null,
    labelEn: null,
  });
  protected readonly max = LIMITS.maxAmenities;

  private readonly shapesByCode = computed(
    () => new Map((this.icons() ?? []).map((icon) => [icon.code, icon.shapes])),
  );

  protected readonly rows = computed<readonly AmenityRow[]>(() => {
    const shapes = this.shapesByCode();
    const fallback = shapes.get(FALLBACK_ICON) ?? [];
    const errors = this.errors();
    return this.amenities().map((amenity, index) => {
      const code = errors[`amenities.${index}.label${this.lang()}`];
      return {
        key: amenity.key,
        label: amenity[`label${this.lang()}`],
        icon: amenity.icon,
        shapes: (amenity.icon ? shapes.get(amenity.icon) : null) ?? fallback,
        error: code ? fieldErrorMessage(code) : null,
      };
    });
  });

  protected readonly listError = computed(() => {
    const code = this.errors()['amenities'];
    return code ? fieldErrorMessage(code) : null;
  });

  protected readonly full = computed(() => this.amenities().length >= this.max);

  protected togglePicker(key: string): void {
    this.openKey.update((open) => (open === key ? null : key));
  }

  protected pick(key: string, icon: string | null): void {
    this.emit(
      this.amenities().map((amenity) => (amenity.key === key ? { ...amenity, icon } : amenity)),
    );
    this.openKey.set(null);
  }

  protected remove(key: string): void {
    this.emit(this.amenities().filter((amenity) => amenity.key !== key));
    this.openKey.set(null);
  }

  protected add(): void {
    const labelFr = this.newFr().trim();
    const labelEn = this.newEn().trim();
    const check = (value: string) =>
      !value
        ? fieldErrorMessage('REQUIRED')
        : value.length > LIMITS.amenityLabel
          ? fieldErrorMessage('TOO_LONG')
          : null;
    const errors = { labelFr: check(labelFr), labelEn: check(labelEn) };
    this.addErrors.set(errors);
    if (errors.labelFr || errors.labelEn || this.full()) {
      return;
    }
    this.emit([...this.amenities(), { key: `n${++nextKey}`, labelFr, labelEn, icon: null }]);
    this.newFr.set('');
    this.newEn.set('');
  }

  protected onEnter(event: Event): void {
    event.preventDefault();
    this.add();
  }

  protected readInput(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  private emit(amenities: AmenityDraft[]): void {
    this.amenitiesChange.emit(amenities);
  }
}
