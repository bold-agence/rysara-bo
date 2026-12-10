import { Injectable, OnDestroy } from '@angular/core';
import { Observable, Subject } from 'rxjs';

/** Nouvelles échangées entre les onglets du back-office. */
export type SessionMessage = 'signed-in' | 'signed-out';

const CHANNEL_NAME = 'rysara-bo-session';

/**
 * Canal entre les onglets (BroadcastChannel) : une déconnexion dans un onglet déconnecte les autres
 * tout de suite, une connexion fait entrer les onglets restés sur la page de connexion. Aucune
 * donnée n'y passe, seulement l'événement (le jeton reste dans la mémoire de chaque onglet).
 */
@Injectable({ providedIn: 'root' })
export class SessionChannel implements OnDestroy {
  private readonly subject = new Subject<SessionMessage>();
  private readonly channel =
    typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL_NAME);

  readonly messages: Observable<SessionMessage> = this.subject.asObservable();

  constructor() {
    if (this.channel) {
      this.channel.onmessage = (event: MessageEvent<unknown>) => {
        if (event.data === 'signed-in' || event.data === 'signed-out') {
          this.subject.next(event.data);
        }
      };
    }
  }

  post(message: SessionMessage): void {
    this.channel?.postMessage(message);
  }

  ngOnDestroy(): void {
    this.channel?.close();
    this.subject.complete();
  }
}
