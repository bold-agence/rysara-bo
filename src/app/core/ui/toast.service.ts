import { Injectable, signal } from '@angular/core';

/** Durée d'affichage d'un message de confirmation (comme le template). */
export const TOAST_DURATION_MS = 3600;

/** Message de confirmation en bas de l'écran (« Mot de passe modifié »…), un à la fois. */
@Injectable({ providedIn: 'root' })
export class ToastService {
  private readonly current = signal<{ id: number; text: string } | null>(null);
  private timer: ReturnType<typeof setTimeout> | null = null;
  private nextId = 0;

  readonly message = this.current.asReadonly();

  show(text: string): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
    }
    this.current.set({ id: ++this.nextId, text });
    this.timer = setTimeout(() => this.hide(), TOAST_DURATION_MS);
  }

  hide(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.current.set(null);
  }
}
