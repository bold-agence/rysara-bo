import { InjectionToken } from '@angular/core';

/** Nom du verrou partagé par tous les onglets du back-office (même origine). */
export const REFRESH_LOCK_NAME = 'rysara-bo-refresh';

/** Exécute une tâche quand aucun autre onglet n'en exécute une sous le même verrou. */
export interface RefreshLock {
  run<T>(task: () => Promise<T>): Promise<T>;
}

/**
 * Un seul rafraîchissement à la fois entre onglets (navigator.locks, verrou exclusif) : chaque
 * onglet attend que le précédent ait fini, puis présente le cookie déjà renouvelé. Sans cela, deux
 * onglets enverraient le même cookie en même temps, et l'API devrait compter sur sa marge de grâce
 * de 15 s pour ne pas y voir un vol.
 *
 * Sans navigator.locks (navigateur ancien, page hors contexte sécurisé), la tâche s'exécute tout
 * de suite : la promesse partagée de SessionService évite déjà les doublons dans l'onglet, et la
 * marge de grâce de l'API couvre les onglets.
 */
export const REFRESH_LOCK = new InjectionToken<RefreshLock>('REFRESH_LOCK', {
  providedIn: 'root',
  factory: () => navigatorLock(globalThis.navigator?.locks),
});

export function navigatorLock(locks: LockManager | undefined): RefreshLock {
  return {
    run: (task) => (locks ? locks.request(REFRESH_LOCK_NAME, { mode: 'exclusive' }, task) : task()),
  };
}
