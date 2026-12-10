import { ApiError } from '../http/api-error';
import { fieldErrorMessage } from '../http/error-messages';

/**
 * Refus de l'API sur une réservation, en phrases claires plutôt que « Certains champs sont à
 * corriger » : chaque champ refusé est nommé, et les refus propres aux réservations sont expliqués
 * (règles de rysara-api, reservation-edits.service.ts).
 */

const FIELD_LABELS: Readonly<Record<string, string>> = {
  sendEmail: 'E-mail au client',
  subject: 'Objet',
  body: 'Message',
  extras: 'Services',
  amount: 'Montant',
  amountMode: 'Montant',
  source: 'Provenance',
  otherSource: 'Provenance',
  internalNote: 'Note interne',
  reason: 'Motif',
};

/** Champs de l'e-mail au client : refusés hors réservation confirmée (modification, services). */
const EMAIL_FIELDS = new Set(['sendEmail', 'subject', 'body']);

/** Phrase d'un champ refusé par l'API (`code` : FIELD_ERRORS de l'API). */
export function reservationFieldMessage(field: string, code: string): string {
  if (code === 'NOT_APPLICABLE' && EMAIL_FIELDS.has(field)) {
    return "Pas d'e-mail au client ici : il n'est proposé que pour une réservation confirmée.";
  }
  if (code === 'NOT_APPLICABLE' && (field === 'source' || field === 'otherSource')) {
    return 'Une demande du site garde la provenance « Site ».';
  }
  if (code === 'NO_GUEST_EMAIL') {
    return "Ce client n'a pas d'adresse e-mail : aucun e-mail ne peut partir.";
  }
  const label = FIELD_LABELS[field] ?? FIELD_LABELS[field.split('.')[0] ?? ''];
  const message = fieldErrorMessage(code);
  return label ? `${label} : ${lowerFirst(message)}` : message;
}

/** Phrase d'une erreur sur un service envoyé (« extras.0.days », « extras.0.code »…). */
export function extraFieldMessage(field: string, code: string): string {
  if (field.endsWith('.days')) {
    return code === 'NOT_APPLICABLE'
      ? "Ce service n'est pas facturé à la journée : pas de jours à indiquer."
      : `Jours : ${lowerFirst(fieldErrorMessage(code))}`;
  }
  return code === 'UNKNOWN_EXTRA' ? "Ce service n'existe plus." : fieldErrorMessage(code);
}

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

/**
 * Message d'ensemble d'un refus : les champs déjà affichés sous leur case (`shown`) sont rappelés
 * en une phrase ; les autres sont décrits un par un.
 */
export function refusalMessage(error: ApiError, shown: (field: string) => boolean = () => false) {
  const fields = Object.entries(error.fields);
  if (error.code !== 'VALIDATION_FAILED' || !fields.length) {
    return error.message;
  }
  const hidden = fields.filter(([field]) => !shown(field));
  if (!hidden.length) {
    return fields.length > 1 ? 'Corrigez les champs indiqués.' : 'Corrigez le champ indiqué.';
  }
  return hidden.map(([field, code]) => reservationFieldMessage(field, code)).join(' ');
}
