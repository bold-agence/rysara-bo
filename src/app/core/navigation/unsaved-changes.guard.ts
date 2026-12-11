import { CanDeactivateFn } from '@angular/router';

/** Écran qui peut retenir la navigation (modifications non enregistrées). */
export interface LeaveGuarded {
  /** Vrai : on peut quitter ; sinon l'écran demande confirmation et répond plus tard. */
  canLeave(): boolean | Promise<boolean>;
}

/** Demande à l'écran s'il peut être quitté (fiche avec des modifications non enregistrées). */
export const unsavedChangesGuard: CanDeactivateFn<LeaveGuarded> = (component) =>
  component.canLeave();
