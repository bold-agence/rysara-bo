import { Injectable, signal } from '@angular/core';
import { Params } from '@angular/router';

/** La dernière liste affichée : références dans l'ordre, et l'adresse de la liste (filtres). */
export interface ListSnapshot {
  readonly references: readonly string[];
  readonly params: Params;
}

/**
 * Mémoire de la liste pour la fiche : « 3 / 25 », réservation précédente ou suivante, et retour à
 * la liste avec les mêmes filtres. Vide quand la fiche est ouverte directement (lien d'un e-mail) :
 * la fiche n'affiche alors pas ces boutons.
 */
@Injectable({ providedIn: 'root' })
export class ReservationListStateService {
  private readonly snapshot = signal<ListSnapshot | null>(null);

  readonly last = this.snapshot.asReadonly();

  remember(snapshot: ListSnapshot): void {
    this.snapshot.set(snapshot);
  }

  /** Réservation supprimée : elle sort de la navigation. */
  forget(reference: string): void {
    const current = this.snapshot();
    if (current) {
      this.snapshot.set({
        ...current,
        references: current.references.filter((item) => item !== reference),
      });
    }
  }
}
