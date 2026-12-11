import { testSettings } from '../../testing/settings-fakes';
import {
  SettingsForm,
  changedFields,
  previewParts,
  sameEmail,
  settingsChanges,
  settingsRequest,
  templateError,
  toSettingsForm,
  validateSettings,
  viewFromParams,
  viewOf,
  viewToParams,
} from './settings-form';

describe('settings form', () => {
  const saved = testSettings();
  const form = (changes: Partial<SettingsForm> = {}): SettingsForm => ({
    ...toSettingsForm(saved),
    ...changes,
  });

  it('starts from the saved values, with no WhatsApp as an empty field', () => {
    expect(changedFields(saved, form())).toEqual([]);
    expect(toSettingsForm(testSettings({ whatsapp: null })).whatsapp).toBe('');
  });

  it('sends only the changed fields, cleaned like the API', () => {
    expect(settingsRequest(saved, form())).toBeNull();
    // Espaces autour et casse de l'e-mail : rien n'a changé.
    expect(settingsRequest(saved, form({ email: ' Reception@Example.com ' }))).toBeNull();
    expect(
      settingsRequest(
        saved,
        form({ email: 'Accueil@Example.com', whatsapp: ' ', checkOutTime: '11:00' }),
      ),
    ).toEqual({ whatsapp: null, email: 'accueil@example.com', checkOutTime: '11:00' });
    // Lettre : espaces gardés, sauts de ligne Windows ramenés à \n.
    expect(
      settingsRequest(saved, form({ confirmationLetterFr: 'Bonjour,\r\n  {summary}\r\n' })),
    ).toEqual({ confirmationLetterFr: 'Bonjour,\n  {summary}\n' });
  });

  it('checks the changed fields with the API rules', () => {
    expect(
      validateSettings(
        saved,
        form({
          name: ' ',
          phone: 'abc',
          whatsapp: '12',
          email: 'pas-une-adresse',
          checkInTime: '25:00',
          address: 'x'.repeat(256),
        }),
      ),
    ).toEqual({
      name: 'REQUIRED',
      address: 'TOO_LONG',
      phone: 'INVALID_PHONE',
      whatsapp: 'INVALID_PHONE',
      email: 'INVALID_EMAIL',
      checkInTime: 'INVALID_TIME',
    });
    expect(validateSettings(saved, form({ phone: '+221 33 000-00.00' }))).toEqual({});
  });

  it('checks the variables of the subjects and the letters', () => {
    const { variables } = saved;
    expect(templateError('Bonjour {firstName}', 'letter', variables)).toBeNull();
    expect(templateError('Bonjour {prenom}', 'letter', variables)).toBe('UNKNOWN_VARIABLE');
    expect(templateError('Bonjour { firstName }', 'letter', variables)).toBe('UNKNOWN_VARIABLE');
    expect(templateError('Bonjour {firstName', 'letter', variables)).toBe('UNMATCHED_BRACE');
    expect(templateError('Séjour {summary}', 'subject', variables)).toBe('NOT_APPLICABLE');
    expect(
      validateSettings(
        saved,
        form({ confirmationSubjectEn: 'Stay {summary}', confirmationLetterFr: '  ' }),
      ),
    ).toEqual({ confirmationSubjectEn: 'NOT_APPLICABLE', confirmationLetterFr: 'REQUIRED' });
  });

  it('refuses {whatsapp} without a WhatsApp number, on the field that changed', () => {
    const letter = `${saved.confirmationLetterFr}\nWhatsApp : {whatsapp}`;
    expect(validateSettings(saved, form({ whatsapp: '', confirmationLetterFr: letter }))).toEqual({
      whatsapp: 'USED_IN_LETTER',
      confirmationLetterFr: 'WHATSAPP_MISSING',
    });
    const withWhatsapp = testSettings({ confirmationLetterFr: letter });
    expect(
      validateSettings(withWhatsapp, { ...toSettingsForm(withWhatsapp), whatsapp: '' }),
    ).toEqual({ whatsapp: 'USED_IN_LETTER' });
  });

  it('lists the changes before → after; a letter is not copied', () => {
    expect(
      settingsChanges(
        saved,
        form({ whatsapp: '', checkInTime: '14:00', confirmationLetterEn: 'Dear {firstName}' }),
      ),
    ).toEqual([
      { field: 'whatsapp', label: 'WhatsApp', before: '+221 70 000 00 00', after: 'Aucun' },
      { field: 'checkInTime', label: 'Arrivée à partir de', before: '15:00', after: '14:00' },
      { field: 'confirmationLetterEn', label: 'Lettre (anglais)', before: '', after: '' },
    ]);
    expect(sameEmail(' Accueil@example.com', 'accueil@example.com ')).toBe(true);
    expect(sameEmail('acceuil@example.com', 'accueil@example.com')).toBe(false);
  });

  it('shows each known variable by its label in the preview, nothing invented', () => {
    expect(previewParts('Bonjour {firstName},\n{summary}\n{prenom}', saved.variables)).toEqual([
      { kind: 'text', text: 'Bonjour ' },
      { kind: 'variable', label: 'Prénom du client' },
      { kind: 'text', text: ',\n' },
      { kind: 'variable', label: 'Récapitulatif du séjour' },
      { kind: 'text', text: '\n{prenom}' },
    ]);
  });

  it('keeps the chosen tab in the address', () => {
    expect(viewFromParams({})).toBe('hotel');
    expect(viewFromParams({ vue: 'email' })).toBe('email');
    expect(viewToParams('email')).toEqual({ vue: 'email' });
    expect(viewToParams('hotel')).toEqual({ vue: null });
    expect(viewOf('email')).toBe('hotel');
    expect(viewOf('confirmationSubjectEn')).toBe('email');
  });
});
