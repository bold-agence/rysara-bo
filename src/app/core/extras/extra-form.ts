import { extraPriceLabel } from '../reservations/reservation-labels';
import { AdminExtra, BillingMode, CreateExtraRequest, UpdateExtraRequest } from './extras.model';

/** Limites de l'API (rysara-api, extra-rules.ts et DTO). */
export const EXTRA_LIMITS = {
  name: 100,
  description: 255,
  maxPrice: 100_000_000,
  maxExtras: 50,
} as const;

/** Facturations, avec les libellés du template. */
export const BILLING_OPTIONS: readonly { readonly value: BillingMode; readonly label: string }[] = [
  { value: 'FLAT', label: 'Forfait (une fois par séjour)' },
  { value: 'PER_NIGHT', label: 'Par nuit' },
  { value: 'PER_DAY', label: 'Par jour (selon les jours utilisés)' },
];

/** Champs de la fenêtre, tels que saisis (prix : chiffres seulement). */
export interface ExtraForm {
  readonly nameFr: string;
  readonly nameEn: string;
  readonly descriptionFr: string;
  readonly descriptionEn: string;
  readonly price: string;
  readonly billing: BillingMode;
  readonly onRequest: boolean;
}

export type ExtraTextField = 'nameFr' | 'nameEn' | 'descriptionFr' | 'descriptionEn';
export const EXTRA_TEXT_FIELDS: readonly ExtraTextField[] = [
  'nameFr',
  'nameEn',
  'descriptionFr',
  'descriptionEn',
];

export function emptyExtraForm(): ExtraForm {
  return {
    nameFr: '',
    nameEn: '',
    descriptionFr: '',
    descriptionEn: '',
    price: '',
    billing: 'FLAT',
    onRequest: false,
  };
}

export function toExtraForm(extra: AdminExtra): ExtraForm {
  return {
    nameFr: extra.nameFr,
    nameEn: extra.nameEn,
    descriptionFr: extra.descriptionFr,
    descriptionEn: extra.descriptionEn,
    price: extra.price === null ? '' : String(extra.price),
    billing: extra.billing,
    onRequest: extra.onRequest,
  };
}

/** Prix affiché, comme sur le site : « 35 000 FCFA », « … / nuit », « … / jour », « Sur demande ». */
export function extraPrice(extra: Pick<AdminExtra, 'price' | 'billing' | 'onRequest'>): string {
  return extra.onRequest ? 'Sur demande' : extraPriceLabel(extra.price, extra.billing);
}

function maxOf(field: ExtraTextField): number {
  return field.startsWith('name') ? EXTRA_LIMITS.name : EXTRA_LIMITS.description;
}

/**
 * Vérifie la saisie avec les règles de l'API : les quatre textes sont obligatoires, le prix aussi
 * sauf « sur demande ». Renvoie le code d'erreur (FIELD_ERROR_MESSAGES) par champ.
 */
export function validateExtraForm(form: ExtraForm): Readonly<Record<string, string>> {
  const errors: Record<string, string> = {};
  for (const field of EXTRA_TEXT_FIELDS) {
    const text = form[field].trim();
    if (!text) {
      errors[field] = 'REQUIRED';
    } else if (text.length > maxOf(field)) {
      errors[field] = 'TOO_LONG';
    }
  }
  if (!form.onRequest) {
    if (!form.price.trim()) {
      errors['price'] = 'REQUIRED';
    } else if (!/^\d+$/.test(form.price)) {
      errors['price'] = 'MUST_BE_INTEGER';
    } else if (Number(form.price) < 1) {
      errors['price'] = 'TOO_SMALL';
    } else if (Number(form.price) > EXTRA_LIMITS.maxPrice) {
      errors['price'] = 'TOO_LARGE';
    }
  }
  return errors;
}

/** Requête de création (textes sans espaces autour ; sur demande : sans prix). */
export function createExtraRequest(form: ExtraForm): CreateExtraRequest {
  return {
    nameFr: form.nameFr.trim(),
    nameEn: form.nameEn.trim(),
    descriptionFr: form.descriptionFr.trim(),
    descriptionEn: form.descriptionEn.trim(),
    billing: form.billing,
    onRequest: form.onRequest,
    price: form.onRequest ? null : Number(form.price),
  };
}

/**
 * Champs modifiés seulement ; null s'il n'y a rien à envoyer. Passer « sur demande » envoie
 * onRequest: true sans prix (l'API l'efface) ; revenir à un prix envoie onRequest: false et le prix.
 */
export function updateExtraRequest(extra: AdminExtra, form: ExtraForm): UpdateExtraRequest | null {
  const request: UpdateExtraRequest = {};
  for (const field of EXTRA_TEXT_FIELDS) {
    const value = form[field].trim();
    if (value !== extra[field]) {
      request[field] = value;
    }
  }
  if (form.billing !== extra.billing) {
    request.billing = form.billing;
  }
  if (form.onRequest !== extra.onRequest) {
    request.onRequest = form.onRequest;
  }
  if (!form.onRequest && Number(form.price) !== extra.price) {
    request.price = Number(form.price);
  }
  return Object.keys(request).length ? request : null;
}

/** Onglet de l'écran, gardé dans l'adresse : `?vue=apercu` pour l'aperçu. */
export type ExtrasView = 'list' | 'preview';

export function viewFromParams(params: Readonly<Record<string, unknown>>): ExtrasView {
  return params['vue'] === 'apercu' ? 'preview' : 'list';
}

export function viewToParams(view: ExtrasView): { vue: string | null } {
  return { vue: view === 'preview' ? 'apercu' : null };
}
