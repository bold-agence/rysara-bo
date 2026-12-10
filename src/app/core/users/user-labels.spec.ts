import { TEST_CATALOG, testSummary } from '../../testing/users-fakes';
import {
  accessSummary,
  dateTime,
  initialOf,
  roleLabel,
  shortDate,
  statusDetail,
} from './user-labels';

const NOW = new Date('2026-12-10T12:00:00Z');

describe('user labels', () => {
  it('names the role', () => {
    expect(roleLabel(testSummary({ isSuperadmin: true }))).toBe('Superadmin');
    expect(roleLabel(testSummary({ permissions: ['users.manage'] }))).toBe("Gère l'équipe");
    expect(roleLabel(testSummary({ permissions: ['messages.read'] }))).toBe('Utilisateur');
  });

  it('sums up the access by module, in the catalogue order', () => {
    const user = testSummary({
      permissions: ['messages.read', 'reservations.view', 'reservations.manage', 'users.manage'],
    });
    expect(accessSummary(user, TEST_CATALOG)).toBe('Réservations, Messages +1');
    expect(accessSummary(user, TEST_CATALOG, 5)).toBe('Réservations, Messages, Équipe');
    expect(accessSummary(user, null)).toBe('4 permissions');
    expect(accessSummary(testSummary({ permissions: [] }), TEST_CATALOG)).toBe('Aucune permission');
    expect(accessSummary(testSummary({ isSuperadmin: true }), TEST_CATALOG)).toBe(
      'Toutes les permissions',
    );
  });

  it('writes dates in French, with the year only when it differs', () => {
    expect(shortDate('2026-11-06T10:00:00Z', NOW, 'UTC')).toBe('6 nov.');
    expect(shortDate('2025-11-06T10:00:00Z', NOW, 'UTC')).toBe('6 nov. 2025');
    expect(dateTime('2026-11-06T14:05:00Z', 'UTC')).toBe('6 nov. 2026 à 14:05');
    expect(dateTime('2026-02-01T09:05:00Z', 'UTC')).toBe('1 févr. 2026 à 09:05');
  });

  it('writes the same months as Intl in French', () => {
    for (let month = 0; month < 12; month++) {
      const date = new Date(Date.UTC(2026, month, 15, 12));
      const intl = new Intl.DateTimeFormat('fr-FR', {
        day: 'numeric',
        month: 'short',
        timeZone: 'UTC',
      }).format(date);
      expect(shortDate(date.toISOString(), date, 'UTC')).toBe(intl);
    }
  });

  it('details the status: last login, or the end of the invitation', () => {
    const active = testSummary({ lastLoginAt: '2026-11-06T10:00:00Z' });
    expect(statusDetail(active, NOW, 'UTC')).toBe('Connexion le 6 nov.');
    expect(statusDetail(testSummary({ lastLoginAt: null }), NOW, 'UTC')).toBe('Aucune connexion');
    const invited = testSummary({ status: 'INVITED', invitationExpiresAt: '2026-12-13T10:00:00Z' });
    expect(statusDetail(invited, NOW, 'UTC')).toBe('Expire le 13 déc.');
    const expired = testSummary({ status: 'INVITED', invitationExpiresAt: '2026-12-01T10:00:00Z' });
    expect(statusDetail(expired, NOW, 'UTC')).toBe('Invitation expirée');
  });

  it('takes the initial of the first name', () => {
    expect(initialOf(testSummary({ firstName: 'élodie' }))).toBe('É');
    expect(initialOf(testSummary({ firstName: ' ', lastName: 'Ba' }))).toBe('B');
  });
});
