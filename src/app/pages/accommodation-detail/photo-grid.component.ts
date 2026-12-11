import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { DraftErrors, LIMITS, PhotoDraft } from '../../core/accommodations/accommodation-draft';
import { moveInOrder, photoUrl } from '../../core/accommodations/accommodation-labels';
import { fieldErrorMessage } from '../../core/http/error-messages';

/** Photo affichée : adresse, numéro, texte alternatif et erreurs des deux langues. */
interface PhotoTile {
  readonly id: number;
  readonly index: number;
  readonly number: number;
  readonly src: string;
  readonly alt: string;
  readonly altFr: string;
  readonly altEn: string;
  readonly altFrError: string | null;
  readonly altEnError: string | null;
}

/**
 * Photos existantes de la fiche, comme le template : la principale en grand (2 × 2), puis la
 * galerie numérotée ; boutons « photo principale », « à gauche », « à droite », « retirer ».
 * Les changements restent dans le brouillon jusqu'à « Enregistrer » (choix validé). Les textes
 * alternatifs (lus par les lecteurs d'écran du site) se modifient sous la grille.
 *
 * Case « Ajouter une photo » du template, grisée (« Bientôt disponible ») : l'envoi de nouvelles
 * photos attend une décision sur le stockage des fichiers. Une image absente du site (fichier
 * introuvable) l'est dit sur sa case, au lieu de son texte alternatif sur fond gris.
 */
@Component({
  selector: 'ry-photo-grid',
  templateUrl: './photo-grid.component.html',
  styleUrl: './photo-grid.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PhotoGridComponent {
  readonly photos = input.required<readonly PhotoDraft[]>();
  /** Adresse du site public : les chemins `/assets/…` sont les siens. */
  readonly siteUrl = input.required<string>();
  /** Nom de l'hébergement (textes alternatifs par défaut). */
  readonly name = input.required<string>();
  readonly editable = input(false);
  readonly errors = input<DraftErrors>({});

  readonly photosChange = output<PhotoDraft[]>();

  protected readonly altMax = LIMITS.alt;
  /** Adresses des images qui n'ont pas pu se charger. */
  protected readonly broken = signal<ReadonlySet<string>>(new Set());

  protected readonly tiles = computed<readonly PhotoTile[]>(() => {
    const errors = this.errors();
    const message = (key: string) => {
      const code = errors[key];
      return code ? fieldErrorMessage(code) : null;
    };
    return this.photos().map((photo, index) => ({
      id: photo.id,
      index,
      number: index + 1,
      src: photoUrl(this.siteUrl(), photo.path),
      alt:
        photo.altFr.trim() ||
        (index === 0 ? `${this.name()}, photo principale` : `${this.name()}, photo ${index + 1}`),
      altFr: photo.altFr,
      altEn: photo.altEn,
      altFrError: message(`photos.${photo.id}.altFr`),
      altEnError: message(`photos.${photo.id}.altEn`),
    }));
  });

  protected readonly main = computed(() => this.tiles()[0] ?? null);
  protected readonly gallery = computed(() => this.tiles().slice(1));
  protected readonly hasAltErrors = computed(() =>
    this.tiles().some((tile) => tile.altFrError || tile.altEnError),
  );

  protected markBroken(src: string): void {
    if (!this.broken().has(src)) {
      this.broken.update((set) => new Set(set).add(src));
    }
  }

  protected move(index: number, delta: number): void {
    this.photosChange.emit(moveInOrder(this.photos(), index, delta));
  }

  /** La photo passe en tête : elle devient la principale, les autres reculent d'un cran. */
  protected makeMain(index: number): void {
    this.photosChange.emit(moveInOrder(this.photos(), index, -index));
  }

  protected remove(index: number): void {
    this.photosChange.emit(this.photos().filter((_, position) => position !== index));
  }

  protected setAlt(id: number, lang: 'Fr' | 'En', event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.photosChange.emit(
      this.photos().map((photo) => (photo.id === id ? { ...photo, [`alt${lang}`]: value } : photo)),
    );
  }
}
