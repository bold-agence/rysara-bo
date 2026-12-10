import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';

/**
 * Champ mot de passe du template, avec l'œil pour afficher ou masquer la saisie. L'œil n'apparaît
 * que s'il y a quelque chose d'écrit, et le mot de passe se masque de nouveau quand le champ est
 * vidé.
 */
@Component({
  selector: 'ry-password-field',
  imports: [ReactiveFormsModule],
  templateUrl: './password-field.component.html',
  styleUrl: './password-field.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PasswordFieldComponent {
  readonly control = input.required<FormControl<string>>();
  readonly label = input.required<string>();
  readonly inputId = input.required<string>();
  /** `current-password` (connexion) ou `new-password` (nouveau mot de passe). */
  readonly autocomplete = input<'current-password' | 'new-password'>('current-password');
  readonly invalid = input(false);
  /** Identifiant du message d'erreur ou d'aide lié au champ (aria-describedby). */
  readonly describedBy = input<string | null>(null);
  /** Champ sur fond noir (texte et intitulé clairs). */
  readonly onDark = input(false);
  /** Champ qui reçoit le focus à l'ouverture d'une fenêtre (ConfirmDialogComponent). */
  readonly dialogFocus = input(false);

  protected readonly shown = signal(false);

  protected toggle(): void {
    this.shown.update((shown) => !shown);
  }

  protected onInput(value: string): void {
    if (!value) {
      this.shown.set(false);
    }
  }
}
