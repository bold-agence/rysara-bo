import { SettingsApi } from '../core/settings/settings-api';
import { AdminSettings } from '../core/settings/settings.model';

/** Variables de l'API (rysara-api src/settings/letter-variables.ts). */
export const TEST_VARIABLES: AdminSettings['variables'] = [
  'firstName',
  'lastName',
  'reference',
  'accommodation',
  'checkIn',
  'checkOut',
  'nights',
  'rooms',
  'adults',
  'children',
  'amount',
  'checkInTime',
  'checkOutTime',
  'phone',
  'whatsapp',
].map((name) => ({ name, inSubject: true }));

/** Paramètres de test (même forme que `GET /admin/settings`), données inventées. */
export function testSettings(overrides: Partial<AdminSettings> = {}): AdminSettings {
  return {
    name: 'Hôtel de test',
    address: '1, rue de l’Exemple, Dakar',
    phone: '+221 30 000 00 00',
    whatsapp: '+221 70 000 00 00',
    email: 'reception@example.com',
    checkInTime: '15:00',
    checkOutTime: '12:00',
    confirmationSubjectFr: 'Votre séjour {reference} est confirmé',
    confirmationSubjectEn: 'Your stay {reference} is confirmed',
    confirmationLetterFr: 'Bonjour {firstName},\n\n{summary}\n\nBien cordialement,\nLa réception',
    confirmationLetterEn: 'Dear {firstName},\n\n{summary}\n\nKind regards,\nThe front desk',
    updatedAt: '2026-01-05T10:00:00.000Z',
    variables: [...TEST_VARIABLES, { name: 'summary', inSubject: false }],
    ...overrides,
  };
}

/** Fausse API des paramètres : chaque méthode est un vi.fn() à régler dans le test. */
export function fakeSettingsApi() {
  return {
    get: vi.fn<SettingsApi['get']>(() => Promise.resolve(testSettings())),
    update: vi.fn<SettingsApi['update']>(),
  };
}
