import { ApiError } from '../http/api-error';
import { fieldErrorMessage } from '../http/error-messages';

/** Limites de l'API pour une réponse. */
export const MAX_REPLY_SUBJECT_LENGTH = 200;
export const MAX_REPLY_LENGTH = 10_000;

export const WRITE_REPLY = "Écrivez votre réponse avant de l'envoyer.";

/** Champs du brouillon de réponse. */
export type ReplyField = 'subject' | 'body';

export type ReplyErrors = Partial<Record<ReplyField, string>>;

/** Comme l'API : fins de ligne et espaces en bout de ligne ignorés. */
function normalize(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .trim();
}

/** Vrai si le texte est le modèle sans rien d'écrit (l'API le refuserait : TEMPLATE_UNCHANGED). */
export function isUnchangedTemplate(body: string, template: string): boolean {
  return normalize(body) === normalize(template);
}

/** Contrôle avant l'aperçu, avec les règles de l'API. Vide : la réponse peut partir. */
export function checkReply(
  draft: { subject: string; body: string },
  template: string | null,
): ReplyErrors {
  const errors: ReplyErrors = {};
  const subject = draft.subject.trim();
  if (!subject) {
    errors.subject = "Indiquez l'objet de l'e-mail.";
  } else if (/[\r\n]/.test(subject)) {
    errors.subject = "L'objet doit tenir sur une seule ligne.";
  } else if (subject.length > MAX_REPLY_SUBJECT_LENGTH) {
    errors.subject = `L'objet dépasse ${MAX_REPLY_SUBJECT_LENGTH} caractères.`;
  }
  if (!draft.body.trim() || (template !== null && isUnchangedTemplate(draft.body, template))) {
    errors.body = WRITE_REPLY;
  } else if (draft.body.length > MAX_REPLY_LENGTH) {
    errors.body = 'La réponse dépasse 10 000 caractères.';
  }
  return errors;
}

/** Phrase d'un refus de l'API sous le champ concerné. */
export function replyFieldMessage(field: ReplyField, code: string): string {
  if (field === 'body' && (code === 'TEMPLATE_UNCHANGED' || code === 'REQUIRED')) {
    return WRITE_REPLY;
  }
  if (field === 'subject' && code === 'INVALID_VALUE') {
    return "L'objet doit tenir sur une seule ligne.";
  }
  if (code === 'TOO_LONG') {
    return field === 'subject'
      ? `L'objet dépasse ${MAX_REPLY_SUBJECT_LENGTH} caractères.`
      : 'La réponse dépasse 10 000 caractères.';
  }
  return fieldErrorMessage(code);
}

/** Erreurs de l'API par champ du brouillon (les autres champs sont ignorés). */
export function replyErrorsOf(error: ApiError): ReplyErrors {
  const errors: ReplyErrors = {};
  for (const field of ['subject', 'body'] as const) {
    const code = error.fields[field];
    if (code !== undefined) {
      errors[field] = replyFieldMessage(field, code);
    }
  }
  return errors;
}
