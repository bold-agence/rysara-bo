import { computed, signal } from '@angular/core';
import { UserProfile } from '../core/auth/session.model';
import { UsersApi } from '../core/users/users-api';
import { CatalogPermission, UserSummary } from '../core/users/users.model';
import { testUser } from './auth-fakes';

/** Catalogue de test, extrait de celui de l'API (même forme que `GET /admin/permissions`). */
export const TEST_CATALOG: CatalogPermission[] = [
  { code: 'dashboard.view', module: 'dashboard', label: 'Voir le tableau de bord' },
  { code: 'reservations.view', module: 'reservations', label: 'Voir les réservations' },
  { code: 'reservations.manage', module: 'reservations', label: 'Gérer les réservations' },
  { code: 'messages.read', module: 'messages', label: 'Lire les messages' },
  { code: 'users.manage', module: 'users', label: "Gérer l'équipe" },
];

/** Personne de l'équipe vue par un gestionnaire (données inventées, @example.com). */
export function testSummary(overrides: Partial<UserSummary> = {}): UserSummary {
  return {
    ...testUser({ id: 7, firstName: 'Fatou', lastName: 'Ba', email: 'fatou.ba@example.com' }),
    invitationExpiresAt: null,
    canManage: true,
    ...overrides,
  };
}

/** Fausse API de l'équipe : chaque méthode est un vi.fn() à régler dans le test. */
export function fakeUsersApi() {
  return {
    list: vi.fn<UsersApi['list']>(),
    get: vi.fn<UsersApi['get']>(),
    invite: vi.fn<UsersApi['invite']>(),
    resendInvitation: vi.fn<UsersApi['resendInvitation']>().mockResolvedValue(undefined),
    updatePermissions: vi.fn<UsersApi['updatePermissions']>(),
    disable: vi.fn<UsersApi['disable']>(),
    enable: vi.fn<UsersApi['enable']>(),
    remove: vi.fn<UsersApi['remove']>().mockResolvedValue(undefined),
    transferSuperadmin: vi.fn<UsersApi['transferSuperadmin']>(),
    permissions: vi.fn<UsersApi['permissions']>().mockResolvedValue(TEST_CATALOG),
  };
}

/**
 * jsdom n'a pas showModal() ni close() : ouverture et fermeture simulées par l'attribut `open`.
 * Le vrai comportement (page inerte, Échap, focus) est vérifié dans Chrome par les tests e2e.
 */
export function polyfillDialog(): void {
  const proto = HTMLDialogElement.prototype as Partial<HTMLDialogElement>;
  proto.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  proto.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
}

/** Session de test pour les écrans de l'équipe : `actor` est la personne connectée. */
export function fakeSession(actor: UserProfile) {
  const user = signal<UserProfile | null>(actor);
  return {
    user,
    isSuperadmin: computed(() => user()?.isSuperadmin === true),
    reloadProfile: vi.fn(() => Promise.resolve(user())),
  };
}
