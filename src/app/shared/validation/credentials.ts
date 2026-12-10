/** Adresse e-mail plausible (même contrôle que le template ; l'API vérifie ensuite). */
export function isEmail(value: string): boolean {
  return /^\S+@\S+\.\S+$/.test(value.trim());
}

/** Longueurs du mot de passe imposées par l'API (PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH). */
export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

/**
 * Contrôle d'un nouveau mot de passe et de sa confirmation : message à afficher, ou null.
 */
export function newPasswordError(password: string, confirmation: string): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `Le mot de passe doit faire ${PASSWORD_MIN_LENGTH} caractères au moins.`;
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    return `Le mot de passe doit faire ${PASSWORD_MAX_LENGTH} caractères au plus.`;
  }
  if (password !== confirmation) {
    return 'Les deux mots de passe ne sont pas identiques.';
  }
  return null;
}
