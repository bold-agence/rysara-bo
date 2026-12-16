import {
  AnimationCallbackEvent,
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
import { ScrollLockService } from '../../core/ui/scroll-lock.service';
import { waitForDialogExit } from './dialog-exit';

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
 * - Tant qu'elle est ouverte, la page derrière ne défile plus (ScrollLockService, logique de
 *   admin.js du template) ; à la fermeture, la page revient exactement à sa position. Les focus
 *   donnés ici ne font jamais défiler la page (`preventScroll`).
 * - Le contenu projeté est dans le formulaire : Entrée dans un champ confirme.
 * - Le parent peut ne créer la fenêtre qu'à l'ouverture (`@if`) : elle se ferme et rend le focus
 *   quand elle disparaît.
 * - Ouverture et fermeture en fondu court (CSS) ; retirée par le parent, elle reste affichée le
 *   temps du fondu de fermeture (`animate.leave`, dialog-exit.ts), la page étant déjà libre.
 * - Sans pied (`footer` faux) : fenêtre de consultation (détail d'une nuit, liste du mois), dont
 *   le contenu porte ses propres boutons ; le focus va alors à la croix. `plain` retire les marges
 *   du contenu (lignes cliquables sur toute la largeur, comme dans le template).
 */
@Component({
  selector: 'ry-confirm-dialog',
  templateUrl: './confirm-dialog.component.html',
  styleUrl: './confirm-dialog.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(animate.leave)': 'leave($event)' },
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
  private readonly scrollLock = inject(ScrollLockService);
  private opener: HTMLElement | null = null;
  /** Cette fenêtre bloque le défilement de la page (une fois, rendu à la fermeture). */
  private locking = false;

  constructor() {
    const injector = inject(Injector);
    effect(() => {
      const dialog = this.dialog().nativeElement;
      if (this.open() && !dialog.open) {
        this.opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        this.lockScroll();
        dialog.removeAttribute('aria-hidden');
        dialog.showModal();
        // Après le rendu : le contenu projeté a ses attributs (data-dialog-focus).
        afterNextRender(
          () =>
            (
              dialog.querySelector<HTMLElement>('[data-dialog-focus]') ??
              (this.cancelButton() ?? this.closeButton()).nativeElement
            ).focus({ preventScroll: true }),
          { injector },
        );
      } else if (!this.open() && dialog.open) {
        this.close(dialog);
      }
    });
    inject(DestroyRef).onDestroy(() => {
      const dialog = this.dialog().nativeElement;
      if (dialog.open) {
        this.close(dialog);
      } else {
        this.unlockScroll();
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

  /** Retrait par le parent : la fenêtre, déjà fermée (onDestroy), finit son fondu. */
  protected leave(event: AnimationCallbackEvent): void {
    waitForDialogExit(event);
  }

  /** Échap : fermeture demandée au parent (rien pendant l'envoi). */
  protected onCancel(event: Event): void {
    event.preventDefault();
    this.dismiss();
  }

  /** Fermeture : la page retrouve sa position, puis le focus revient sans la faire défiler. */
  private close(dialog: HTMLDialogElement): void {
    dialog.close();
    // Encore visible le temps du fondu : déjà hors de l'arbre d'accessibilité.
    dialog.setAttribute('aria-hidden', 'true');
    this.unlockScroll();
    this.restoreFocus();
  }

  private lockScroll(): void {
    if (!this.locking) {
      this.locking = true;
      this.scrollLock.lock();
    }
  }

  private unlockScroll(): void {
    if (this.locking) {
      this.locking = false;
      this.scrollLock.unlock();
    }
  }

  private restoreFocus(): void {
    const target =
      this.opener?.isConnected && !this.opener.closest('[inert]')
        ? this.opener
        : document.getElementById('main');
    this.opener = null;
    target?.focus({ preventScroll: true });
  }
}
