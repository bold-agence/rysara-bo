import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  effect,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';

/**
 * Fenêtre de confirmation, au style des fenêtres du template (voile noir, panneau blanc, surtitre,
 * titre, croix de fermeture). Élément `<dialog>` natif ouvert avec showModal() : le reste de la
 * page devient inerte, le focus reste dans la fenêtre, Échap la ferme.
 *
 * - Le focus va d'abord au premier élément marqué `data-dialog-focus` du contenu projeté (champ
 *   mot de passe), sinon au bouton « Annuler » : une action destructrice n'est jamais validée par
 *   mégarde.
 * - À la fermeture, le focus revient au bouton qui a ouvert la fenêtre (ou au contenu principal
 *   s'il a disparu).
 * - Le contenu projeté est dans le formulaire : Entrée dans un champ confirme.
 * - Le parent peut ne créer la fenêtre qu'à l'ouverture (`@if`) : elle se ferme et rend le focus
 *   quand elle disparaît.
 * - Sans pied (`footer` faux) : fenêtre de consultation (détail d'une nuit, liste du mois), dont
 *   le contenu porte ses propres boutons ; le focus va alors à la croix. `plain` retire les marges
 *   du contenu (lignes cliquables sur toute la largeur, comme dans le template).
 */
@Component({
  selector: 'ry-confirm-dialog',
  templateUrl: './confirm-dialog.component.html',
  styleUrl: './confirm-dialog.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfirmDialogComponent {
  readonly open = input.required<boolean>();
  readonly kicker = input.required<string>();
  readonly heading = input.required<string>();
  readonly confirmLabel = input.required<string>();
  readonly pending = input(false);
  readonly error = input<string | null>(null);
  /** Identifiant unique (titre et message d'erreur). */
  readonly dialogId = input.required<string>();
  /** Fenêtre large (720 px) : formulaires de saisie, e-mail à relire. */
  readonly wide = input(false);
  /** Bouton de confirmation grisé (rien à enregistrer). */
  readonly confirmDisabled = input(false);
  /** Pied « Annuler / confirmer » ; faux : fenêtre de consultation. */
  readonly footer = input(true);
  /** Contenu sans marges ni séparateur. */
  readonly plain = input(false);

  readonly confirmed = output<void>();
  readonly dismissed = output<void>();

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly cancelButton = viewChild<ElementRef<HTMLButtonElement>>('cancel');
  private readonly closeButton = viewChild.required<ElementRef<HTMLButtonElement>>('close');
  private opener: HTMLElement | null = null;

  constructor() {
    const injector = inject(Injector);
    effect(() => {
      const dialog = this.dialog().nativeElement;
      if (this.open() && !dialog.open) {
        this.opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        dialog.showModal();
        // Après le rendu : le contenu projeté a ses attributs (data-dialog-focus).
        afterNextRender(
          () =>
            (
              dialog.querySelector<HTMLElement>('[data-dialog-focus]') ??
              (this.cancelButton() ?? this.closeButton()).nativeElement
            ).focus(),
          { injector },
        );
      } else if (!this.open() && dialog.open) {
        dialog.close();
        this.restoreFocus();
      }
    });
    inject(DestroyRef).onDestroy(() => {
      const dialog = this.dialog().nativeElement;
      if (dialog.open) {
        dialog.close();
        this.restoreFocus();
      }
    });
  }

  protected submit(event: Event): void {
    event.preventDefault();
    if (!this.pending() && !this.confirmDisabled() && this.footer()) {
      this.confirmed.emit();
    }
  }

  protected dismiss(): void {
    if (!this.pending()) {
      this.dismissed.emit();
    }
  }

  /** Échap : fermeture demandée au parent (rien pendant l'envoi). */
  protected onCancel(event: Event): void {
    event.preventDefault();
    this.dismiss();
  }

  private restoreFocus(): void {
    const target =
      this.opener?.isConnected && !this.opener.closest('[inert]')
        ? this.opener
        : document.getElementById('main');
    this.opener = null;
    target?.focus();
  }
}
