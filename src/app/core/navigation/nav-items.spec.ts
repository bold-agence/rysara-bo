import { NavItem, homePath, visibleNavItems } from './nav-items';

const ITEMS: NavItem[] = [
  { label: 'Tableau de bord', path: '/dashboard', permissions: ['dashboard.view'] },
  {
    label: 'Réservations',
    path: '/reservations',
    permissions: ['reservations.view', 'reservations.manage'],
    badge: 'pendingReservations',
  },
  { label: 'Utilisateurs', path: '/users', permissions: ['users.manage'] },
];

describe('navigation', () => {
  it('shows only the entries the person may open', () => {
    const owned = new Set(['reservations.manage']);
    expect(visibleNavItems(ITEMS, owned).map((item) => item.path)).toEqual(['/reservations']);
  });

  it('starts on the first permitted screen, else on the account page', () => {
    expect(homePath(ITEMS, new Set(['users.manage', 'dashboard.view']))).toBe('/dashboard');
    expect(homePath(ITEMS, new Set(['users.manage']))).toBe('/users');
    expect(homePath(ITEMS, new Set())).toBe('/account');
  });
});
