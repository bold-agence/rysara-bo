import {
  PermissionActor,
  permissionLock,
  permissionsToSend,
  samePermissions,
} from './permission-rules';

const superadmin: PermissionActor = { isSuperadmin: true, permissions: [] };
const manager: PermissionActor = {
  isSuperadmin: false,
  permissions: ['users.manage', 'reservations.view', 'messages.read'],
};

describe('permission rules (mirror of assertCanGrant / assertCanRevoke)', () => {
  it.each([
    [superadmin, 'users.manage', null],
    [superadmin, 'settings.manage', null],
    [superadmin, 'spa.manage', null],
    [manager, 'reservations.view', null],
    [manager, 'messages.read', null],
    [manager, 'users.manage', 'superadmin-only'],
    [manager, 'reservations.manage', 'not-owned'],
    [manager, 'spa.manage', 'not-owned'],
  ] as const)('%o on %s → %s', (actor, code, lock) => {
    expect(permissionLock(actor, code)).toBe(lock);
  });

  it('keeps the permissions the actor cannot touch, and follows the boxes for the others', () => {
    const current = ['reservations.view', 'accommodations.pricing'];
    const chosen = new Set(['messages.read', 'accommodations.pricing', 'settings.manage']);
    // reservations.view décochée (permise : retirée), messages.read cochée (permise : donnée),
    // accommodations.pricing gardée (non permise), settings.manage ignorée (non permise).
    expect(permissionsToSend(manager, current, chosen).sort()).toEqual([
      'accommodations.pricing',
      'messages.read',
    ]);
  });

  it('never sends a permission the actor does not own, even if it was checked', () => {
    const chosen = new Set(['users.manage', 'reservations.view', 'dashboard.view']);
    expect(permissionsToSend(manager, [], chosen)).toEqual(['reservations.view']);
  });

  it('lets the superadmin send any list', () => {
    const chosen = new Set(['users.manage', 'dashboard.view']);
    expect(permissionsToSend(superadmin, ['messages.read'], chosen)).toEqual([
      'users.manage',
      'dashboard.view',
    ]);
  });

  it('compares two lists without caring about order', () => {
    expect(samePermissions(['a', 'b'], ['b', 'a'])).toBe(true);
    expect(samePermissions(['a'], ['a', 'b'])).toBe(false);
  });
});
