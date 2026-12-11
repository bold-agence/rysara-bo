import { AdminSettings, UpdateSettingsRequest } from '../../core/settings/settings.model';
import { isEmail } from '../../shared/validation/credentials';

/**
 * Règles de l'écran Paramètres, en fonctions pures : mêmes vérifications que l'API avant l'envoi
 * (rysara-api src/settings : DTO, letter-variables.ts, settings-rules.ts), requête des seuls champs
 * changés, récapitulatif avant → après, aperçu de la lettre avec les variables en clair.
 */

/** Limites de l'API. */
export const SETTINGS_LIMITS = {
  name: 100,
  address: 255,
  phone: 30,
  email: 254,
  subject: 200,
  letter: 10_000,
} as const;

/** Format du téléphone accepté par l'API (PHONE_PATTERN) : chiffres, espaces, points, tirets, « + » au début. */
const PHONE_PATTERN = /^\+?[0-9][0-9 .-]{5,}$/;
/** HH:MM, de 00:00 à 23:59 (TIME_PATTERN de l'API). */
const TIME_PATTERN = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

export type Lang = 'Fr' | 'En';
export type HotelField =
  'name' | 'address' | 'phone' | 'whatsapp' | 'email' | 'checkInTime' | 'checkOutTime';
export type TemplateField =
  | 'confirmationSubjectFr'
  | 'confirmationSubjectEn'
  | 'confirmationLetterFr'
  | 'confirmationLetterEn';
export type SettingsField = HotelField | TemplateField;

export const HOTEL_FIELDS: readonly HotelField[] = [
  'name',
  'address',
  'phone',
  'whatsapp',
  'email',
  'checkInTime',
  'checkOutTime',
];
export const TEMPLATE_FIELDS: readonly TemplateField[] = [
  'confirmationSubjectFr',
  'confirmationSubjectEn',
  'confirmationLetterFr',
  'confirmationLetterEn',
];
const ALL_FIELDS: readonly SettingsField[] = [...HOTEL_FIELDS, ...TEMPLATE_FIELDS];

/** Libellés des champs (formulaire et récapitulatif). */
export const FIELD_LABELS: Readonly<Record<SettingsField, string>> = {
  name: "Nom de l'hôtel",
  address: 'Adresse',
  phone: 'Téléphone',
  whatsapp: 'WhatsApp',
  email: "E-mail de l'hôtel",
  checkInTime: 'Arrivée à partir de',
  checkOutTime: 'Départ avant',
  confirmationSubjectFr: 'Objet (français)',
  confirmationSubjectEn: 'Objet (anglais)',
  confirmationLetterFr: 'Lettre (français)',
  confirmationLetterEn: 'Lettre (anglais)',
};

/** Saisie de l'écran : tout en texte (WhatsApp vide = pas de WhatsApp). */
export type SettingsForm = Readonly<Record<SettingsField, string>>;

export type SettingsErrors = Readonly<Partial<Record<SettingsField, string>>>;

export function toSettingsForm(settings: AdminSettings): SettingsForm {
  return {
    name: settings.name,
    address: settings.address,
    phone: settings.phone,
    whatsapp: settings.whatsapp ?? '',
    email: settings.email,
    checkInTime: settings.checkInTime,
    checkOutTime: settings.checkOutTime,
    confirmationSubjectFr: settings.confirmationSubjectFr,
    confirmationSubjectEn: settings.confirmationSubjectEn,
    confirmationLetterFr: settings.confirmationLetterFr,
    confirmationLetterEn: settings.confirmationLetterEn,
  };
}

// ── Variables des objets et des lettres

/** Libellés français des variables de l'API (aide et aperçu). */
const VARIABLE_LABELS: Readonly<Record<string, string>> = {
  firstName: 'Prénom du client',
  lastName: 'Nom du client',
  reference: 'Référence de la réservation',
  accommodation: 'Hébergement réservé',
  checkIn: "Date d'arrivée",
  checkOut: 'Date de départ',
  nights: 'Nombre de nuits',
  rooms: 'Nombre de chambres',
  adults: "Nombre d'adultes",
  children: "Nombre d'enfants",
  amount: 'Montant estimé',
  checkInTime: "Heure d'arrivée",
  checkOutTime: 'Heure de départ',
  phone: "Téléphone de l'hôtel",
  whatsapp: "WhatsApp de l'hôtel",
  summary: 'Récapitulatif du séjour',
};

/** Libellé d'une variable ; une variable que l'écran ne connaît pas garde son nom. */
export function variableLabel(name: string): string {
  return VARIABLE_LABELS[name] ?? name;
}

const VARIABLE = /\{([^{}]*)\}/g;

function variablesIn(text: string): string[] {
  return [...text.matchAll(VARIABLE)].map((match) => match[1] ?? '');
}

/**
 * Premier problème d'un objet ou d'une lettre (règle de l'API, même ordre) : variable inconnue,
 * accolade seule, {summary} (ou toute variable de la lettre seulement) dans l'objet.
 */
export function templateError(
  text: string,
  kind: 'subject' | 'letter',
  variables: readonly { name: string; inSubject: boolean }[],
): string | null {
  const known = new Map(variables.map((variable) => [variable.name, variable]));
  const names = variablesIn(text);
  if (names.some((name) => !known.has(name))) {
    return 'UNKNOWN_VARIABLE';
  }
  if (/[{}]/.test(text.replace(VARIABLE, ''))) {
    return 'UNMATCHED_BRACE';
  }
  if (kind === 'subject' && names.some((name) => !known.get(name)?.inSubject)) {
    return 'NOT_APPLICABLE';
  }
  return null;
}

/** Morceau de l'aperçu : texte tel quel, ou variable montrée par son libellé. */
export type PreviewPart =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'variable'; readonly label: string };

/**
 * Aperçu d'un objet ou d'une lettre (choix validé) : chaque variable connue devient son libellé
 * (« [Prénom du client] ») ; aucune valeur inventée, aucun montant. Le reste est gardé tel quel
 * (une variable inconnue aussi : l'erreur est sous le champ).
 */
export function previewParts(
  text: string,
  variables: readonly { name: string }[],
): readonly PreviewPart[] {
  const known = new Set(variables.map(({ name }) => name));
  const parts: PreviewPart[] = [];
  let last = 0;
  for (const match of text.matchAll(VARIABLE)) {
    const name = match[1] ?? '';
    if (!known.has(name)) {
      continue;
    }
    if (match.index > last) {
      parts.push({ kind: 'text', text: text.slice(last, match.index) });
    }
    parts.push({ kind: 'variable', label: variableLabel(name) });
    last = match.index + match[0].length;
  }
  if (last < text.length) {
    parts.push({ kind: 'text', text: text.slice(last) });
  }
  return parts;
}

// ── Vérifications avant envoi

function requiredText(value: string, max: number): string | null {
  const text = value.trim();
  if (!text) {
    return 'REQUIRED';
  }
  return text.length > max ? 'TOO_LONG' : null;
}

function phoneError(value: string): string | null {
  const phone = value.trim();
  if (phone.length > SETTINGS_LIMITS.phone) {
    return 'TOO_LONG';
  }
  return PHONE_PATTERN.test(phone) ? null : 'INVALID_PHONE';
}

/**
 * Vérifie la saisie avec les règles de l'API. Seuls les champs changés comptent (comme l'API, qui
 * ne revérifie pas ce qui est déjà enregistré), sauf la règle WhatsApp qui croise les champs :
 * sans numéro WhatsApp, aucun objet ni aucune lettre ne doit contenir {whatsapp}.
 */
export function validateSettings(saved: AdminSettings, form: SettingsForm): SettingsErrors {
  const changed = new Set(changedFields(saved, form));
  const errors: Partial<Record<SettingsField, string>> = {};
  const check = (field: SettingsField, error: string | null) => {
    if (error && changed.has(field)) {
      errors[field] = error;
    }
  };
  check('name', requiredText(form.name, SETTINGS_LIMITS.name));
  check('address', requiredText(form.address, SETTINGS_LIMITS.address));
  check('phone', form.phone.trim() ? phoneError(form.phone) : 'REQUIRED');
  check('whatsapp', form.whatsapp.trim() ? phoneError(form.whatsapp) : null);
  const email = form.email.trim();
  check(
    'email',
    !email
      ? 'REQUIRED'
      : email.length > SETTINGS_LIMITS.email
        ? 'TOO_LONG'
        : isEmail(email)
          ? null
          : 'INVALID_EMAIL',
  );
  check('checkInTime', TIME_PATTERN.test(form.checkInTime) ? null : 'INVALID_TIME');
  check('checkOutTime', TIME_PATTERN.test(form.checkOutTime) ? null : 'INVALID_TIME');
  for (const field of TEMPLATE_FIELDS) {
    const subject = field.startsWith('confirmationSubject');
    const text = form[field];
    check(
      field,
      requiredText(text, subject ? SETTINGS_LIMITS.subject : SETTINGS_LIMITS.letter) ??
        (subject && /[\r\n]/.test(text) ? 'INVALID_VALUE' : null) ??
        templateError(text, subject ? 'subject' : 'letter', saved.variables),
    );
  }
  if (!form.whatsapp.trim()) {
    let used = false;
    for (const field of TEMPLATE_FIELDS) {
      if (variablesIn(form[field]).includes('whatsapp')) {
        used = true;
        if (changed.has(field) && !errors[field]) {
          errors[field] = 'WHATSAPP_MISSING';
        }
      }
    }
    if (used && changed.has('whatsapp')) {
      errors.whatsapp = 'USED_IN_LETTER';
    }
  }
  return errors;
}

// ── Requête et récapitulatif

/** Valeur envoyée : une ligne sans espaces autour, e-mail en minuscules, lettre telle quelle. */
function normalized(field: SettingsField, value: string): string | null {
  if (field === 'confirmationLetterFr' || field === 'confirmationLetterEn') {
    return value.replace(/\r\n?/g, '\n');
  }
  const text = value.trim();
  if (field === 'email') {
    return text.toLowerCase();
  }
  if (field === 'whatsapp') {
    return text || null;
  }
  return text;
}

function savedValue(saved: AdminSettings, field: SettingsField): string | null {
  return saved[field];
}

/** Champs dont la valeur envoyée différerait de la valeur enregistrée, dans l'ordre de l'écran. */
export function changedFields(saved: AdminSettings, form: SettingsForm): SettingsField[] {
  return ALL_FIELDS.filter((field) => normalized(field, form[field]) !== savedValue(saved, field));
}

/** Requête des seuls champs changés ; null s'il n'y a rien à envoyer. */
export function settingsRequest(
  saved: AdminSettings,
  form: SettingsForm,
): UpdateSettingsRequest | null {
  const fields = changedFields(saved, form);
  if (!fields.length) {
    return null;
  }
  return Object.fromEntries(
    fields.map((field) => [field, normalized(field, form[field])]),
  ) as UpdateSettingsRequest;
}

/** Ligne du récapitulatif avant → après ; une lettre n'est pas recopiée (son aperçu est à l'écran). */
export interface SettingsChange {
  readonly field: SettingsField;
  readonly label: string;
  readonly before: string;
  readonly after: string;
}

const NONE = 'Aucun';

function shown(field: SettingsField, value: string | null): string {
  if (field === 'confirmationLetterFr' || field === 'confirmationLetterEn') {
    return '';
  }
  return value === null || value === '' ? NONE : value;
}

export function settingsChanges(saved: AdminSettings, form: SettingsForm): SettingsChange[] {
  return changedFields(saved, form).map((field) => ({
    field,
    label: FIELD_LABELS[field],
    before: shown(field, savedValue(saved, field)),
    after: shown(field, normalized(field, form[field])),
  }));
}

/** L'adresse ressaisie est la même que la nouvelle (sans tenir compte de la casse ni des espaces). */
export function sameEmail(typed: string, email: string): boolean {
  return typed.trim().toLowerCase() === email.trim().toLowerCase();
}

// ── Onglets

/** Onglet de l'écran, gardé dans l'adresse : `?vue=email` pour l'e-mail de confirmation. */
export type SettingsView = 'hotel' | 'email';

export function viewFromParams(params: Readonly<Record<string, unknown>>): SettingsView {
  return params['vue'] === 'email' ? 'email' : 'hotel';
}

export function viewToParams(view: SettingsView): { vue: string | null } {
  return { vue: view === 'email' ? 'email' : null };
}

/** Onglet où se trouve un champ (pour ouvrir celui d'une erreur). */
export function viewOf(field: SettingsField): SettingsView {
  return (TEMPLATE_FIELDS as readonly string[]).includes(field) ? 'email' : 'hotel';
}

/** Langue d'un champ de l'e-mail de confirmation. */
export function langOf(field: TemplateField): Lang {
  return field.endsWith('Fr') ? 'Fr' : 'En';
}
