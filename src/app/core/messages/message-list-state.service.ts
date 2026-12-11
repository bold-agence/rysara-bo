import { Injectable, signal } from '@angular/core';
import { Params } from '@angular/router';

/** La dernière liste affichée : identifiants dans l'ordre, dossier, et adresse de la liste. */
export interface MessageListSnapshot {
  readonly ids: readonly number[];
  readonly archived: boolean;
  readonly params: Params;
}

/**
 * Mémoire de la liste pour la lecture d'un message : message précédent ou suivant, et retour à la
 * liste avec les mêmes filtres. Vide quand le message est ouvert directement (lien de l'e-mail
 * « Nouveau message ») : la page n'affiche alors pas ces boutons.
 */
@Injectable({ providedIn: 'root' })
export class MessageListStateService {
  private readonly snapshot = signal<MessageListSnapshot | null>(null);

  readonly last = this.snapshot.asReadonly();

  remember(snapshot: MessageListSnapshot): void {
    this.snapshot.set(snapshot);
  }

  /** Message archivé, remis dans la boîte ou supprimé : il sort de la navigation. */
  forget(id: number): void {
    const current = this.snapshot();
    if (current) {
      this.snapshot.set({ ...current, ids: current.ids.filter((item) => item !== id) });
    }
  }
}
