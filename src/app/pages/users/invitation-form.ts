import { isEmail } from '../../shared/validation/credentials';

/** Champs texte du formulaire d'invitation (mêmes noms que InviteUserDto de rysara-api). */
export type InvitationField = 'firstName' | 'lastName' | 'email' | 'phone';

/** Longueurs maximales imposées par l'API. */
export const NAME_MAX_LENGTH = 100;
export const PHONE_MAX_LENGTH = 30;

/** Format du téléphone accepté par l'API (PHONE_PATTERN) : chiffres, espaces, points, tirets, « + » au début. */
export const PHONE_PATTERN = /^\+?[0-9][0-9 .-]{5,}$/;

/**
 * Contrôle avant l'envoi, avec les règles de l'API : un message par champ à corriger (aucun : le
 * formulaire peut partir). L'API vérifie de nouveau.
 */
export function invitationErrors(
  value: Readonly<Record<InvitationField, string>>,
): Partial<Record<InvitationField, string>> {
  const errors: Partial<Record<InvitationField, string>> = {};
  const firstName = value.firstName.trim();
  const lastName = value.lastName.trim();
  const phone = value.phone.trim();
  if (!firstName) {
    errors.firstName = 'Indiquez le prénom.';
  } else if (firstName.length > NAME_MAX_LENGTH) {
    errors.firstName = `${NAME_MAX_LENGTH} caractères au plus.`;
  }
  if (!lastName) {
    errors.lastName = 'Indiquez le nom.';
  } else if (lastName.length > NAME_MAX_LENGTH) {
    errors.lastName = `${NAME_MAX_LENGTH} caractères au plus.`;
  }
  if (!isEmail(value.email)) {
    errors.email = 'Adresse e-mail invalide.';
  }
  if (phone && (phone.length > PHONE_MAX_LENGTH || !PHONE_PATTERN.test(phone))) {
    errors.phone = 'Numéro de téléphone invalide.';
  }
  return errors;
}
