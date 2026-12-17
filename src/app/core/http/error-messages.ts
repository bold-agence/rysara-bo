/**
 * Traduction en français des codes d'erreur renvoyés par rysara-api.
 *
 * L'API répond toujours `{ statusCode, code, message }` (message technique en anglais), et pour une
 * validation `{ statusCode: 400, code: 'VALIDATION_FAILED', errors: { champ: 'CODE' } }`. Le
 * back-office n'affiche jamais le message anglais : il traduit le code.
 *
 * Les deux listes doivent suivre celles de l'API (src/common/errors/error-codes.ts de rysara-api) :
 * le typage oblige à traduire chaque code listé ici, et `npm run test:scripts` compare ces listes à
 * celles de l'API quand le dossier rysara-api est à côté.
 */

/** Phrase française de chaque code d'erreur de l'API. */
export const API_ERROR_MESSAGES = {
  // Erreurs générales
  BAD_REQUEST: 'La demande est incorrecte.',
  VALIDATION_FAILED: 'Certains champs sont à corriger.',
  INVALID_ID: 'Cet identifiant est incorrect.',
  AUTHENTICATION_REQUIRED: 'Connectez-vous pour continuer.',
  TOKEN_EXPIRED: 'Votre session a expiré. Reconnectez-vous.',
  INVALID_TOKEN: 'Votre session a expiré. Reconnectez-vous.',
  SESSION_EXPIRED: 'Votre session a expiré. Reconnectez-vous.',
  FORBIDDEN: 'Cette action ne vous est pas permise.',
  ORIGIN_NOT_ALLOWED: "Cette page n'est pas autorisée à se connecter à l'API.",
  PERMISSION_DENIED: "Vous n'avez pas la permission de faire cette action.",
  SUPERADMIN_REQUIRED: 'Cette action est réservée au superadmin.',
  NOT_FOUND: 'Élément introuvable.',
  PAYLOAD_TOO_LARGE: "L'envoi est trop volumineux.",
  TOO_MANY_REQUESTS: 'Trop de tentatives. Patientez une minute avant de réessayer.',
  INTERNAL_ERROR: 'Une erreur est survenue sur le serveur. Réessayez dans un instant.',
  HTTP_ERROR: "La demande n'a pas abouti.",

  // Authentification
  INVALID_CREDENTIALS: 'E-mail ou mot de passe incorrect.',
  INVALID_CURRENT_PASSWORD: 'Le mot de passe actuel est incorrect.',
  INVALID_OR_EXPIRED_TOKEN: "Ce lien n'est plus valable : il a expiré ou a déjà servi.",

  // Utilisateurs et invitations
  USER_NOT_FOUND: 'Utilisateur introuvable.',
  EMAIL_ALREADY_USED: 'Une personne utilise déjà cette adresse e-mail.',
  USER_NOT_INVITED: "Cette personne n'a pas d'invitation en attente.",
  CANNOT_GRANT_PERMISSION: 'Vous ne pouvez pas donner une permission que vous n’avez pas.',
  CANNOT_REVOKE_PERMISSION: 'Vous ne pouvez pas retirer une permission que vous n’avez pas.',
  CANNOT_MANAGE_SELF: 'Vous ne pouvez pas faire cette action sur votre propre compte.',
  CANNOT_MANAGE_SUPERADMIN: 'Le superadmin ne peut être ni modifié, ni désactivé, ni supprimé.',
  CANNOT_MANAGE_USER_MANAGER: "Seul le superadmin peut agir sur une personne qui gère l'équipe.",
  USER_NOT_ACTIVE: "Ce compte n'est pas actif.",
  USER_NOT_DISABLED: "Ce compte n'est pas désactivé.",
  EMAIL_DELIVERY_FAILED: "L'e-mail n'a pas pu partir. Réessayez dans un instant.",

  // Hébergements
  ACCOMMODATION_NOT_FOUND: 'Hébergement introuvable.',
  PHOTO_NOT_FOUND: 'Photo introuvable pour cet hébergement.',
  RATE_NOT_APPLICABLE: "Les chambres n'ont qu'un prix par nuit, et les studios que des forfaits.",
  ICON_NOT_FOUND: 'Icône inconnue.',
  INVALID_ORDER: "L'ordre envoyé doit contenir chaque élément une seule fois.",
  TOO_MANY_PHOTOS: 'Cet hébergement a déjà le nombre maximal de photos.',
  ACCOMMODATION_INCOMPLETE: 'Cet hébergement est incomplet : il ne peut pas être mis en ligne.',

  // Services
  EXTRA_NOT_FOUND: 'Service introuvable.',
  TOO_MANY_EXTRAS: 'Le nombre maximal de services est atteint.',
  EXTRA_IN_USE: 'Ce service figure dans des réservations : il ne peut pas être supprimé.',

  // Disponibilités
  NOT_ENOUGH_ROOMS: "Il n'y a pas assez de chambres libres sur ces dates.",
  NOTHING_TO_CANCEL: "Il n'y a rien à annuler sur ces dates.",
  BELOW_CONFIRMED_RESERVATIONS:
    'Impossible : des réservations confirmées occupent déjà ces chambres.',
  INVALID_BATCH_ID: 'Cet identifiant de modification est incorrect.',
  BATCH_NOT_FOUND: 'Modification introuvable.',
  BATCH_STARTED: 'Cette modification a déjà commencé : elle ne peut plus être changée.',
  BATCH_IN_PAST: 'Cette modification est passée : elle ne peut plus être changée.',

  // Réservations
  RESERVATION_NOT_FOUND: 'Réservation introuvable.',
  INVALID_REFERENCE: 'Cette référence de réservation est incorrecte.',
  INVALID_RESERVATION_STATUS:
    "Cette action n'est pas possible dans l'état actuel de la réservation (traitée entre-temps, ou demande expirée).",
  STAY_OVER: 'Ce séjour est terminé : il ne peut plus être modifié.',
  WEBSITE_RESERVATION: 'Une demande du site ne se supprime pas : refusez-la ou annulez-la.',
  GUEST_EMAIL_TAKEN: 'Cette adresse e-mail est déjà celle d’un autre client.',

  // Messages
  MESSAGE_NOT_FOUND: 'Message introuvable.',
  MESSAGE_NOT_ARCHIVED: 'Archivez ce message avant de le supprimer.',
} as const satisfies Record<string, string>;

/** Code d'erreur de l'API. */
export type ApiErrorCode = keyof typeof API_ERROR_MESSAGES;

/** Phrase française de chaque code d'erreur de champ (réponse VALIDATION_FAILED). */
export const FIELD_ERROR_MESSAGES = {
  REQUIRED: 'Ce champ est obligatoire.',
  MUST_BE_STRING: 'Ce champ doit être un texte.',
  MUST_BE_BOOLEAN: 'Valeur incorrecte.',
  MUST_BE_ARRAY: 'Valeur incorrecte.',
  INVALID_EMAIL: 'Adresse e-mail invalide.',
  INVALID_PHONE: 'Numéro de téléphone invalide.',
  TOO_LONG: 'Ce texte est trop long.',
  PASSWORD_TOO_SHORT: 'Le mot de passe doit faire 10 caractères au moins.',
  PASSWORD_TOO_LONG: 'Le mot de passe doit faire 128 caractères au plus.',
  UNKNOWN_PERMISSION: 'Permission inconnue.',
  UNKNOWN_FIELD: 'Champ inconnu.',
  INVALID_VALUE: 'Valeur incorrecte.',
  MUST_BE_INTEGER: 'Indiquez un nombre entier.',
  TOO_SMALL: 'Valeur trop petite.',
  TOO_LARGE: 'Valeur trop grande.',
  TOO_MANY_ITEMS: "Trop d'éléments.",
  INVALID_PATH: 'Adresse incorrecte.',
  RATES_NOT_INCREASING: 'Les forfaits doivent augmenter avec le nombre de nuits.',
  NOT_APPLICABLE: "Ce champ ne s'applique pas ici.",
  INVALID_TIME: 'Heure incorrecte (format HH:MM).',
  UNKNOWN_VARIABLE: 'Ce texte contient une variable inconnue.',
  UNMATCHED_BRACE: 'Une accolade n’est pas fermée.',
  WHATSAPP_MISSING: "Indiquez d'abord un numéro WhatsApp.",
  USED_IN_LETTER: 'Cette valeur est utilisée dans une lettre.',
  INVALID_DATE: 'Date incorrecte.',
  PAST_DATE: 'Cette date est passée.',
  INVALID_RANGE: 'La date de fin doit suivre la date de début.',
  PERIOD_TOO_LONG: 'Période trop longue.',
  TOO_MANY_GUESTS: 'Trop de personnes pour cet hébergement.',
  ABOVE_STOCK: 'Plus que le nombre de chambres disponibles.',
  UNKNOWN_EXTRA: 'Service inconnu.',
  NO_GUEST_EMAIL: "Ce client n'a pas d'adresse e-mail.",
  UNREPLACED_VARIABLE: 'Une variable du texte n’a pas été remplacée.',
  TEMPLATE_UNCHANGED: "Le texte n'a pas été modifié.",
} as const satisfies Record<string, string>;

/** Code d'erreur d'un champ. */
export type FieldErrorCode = keyof typeof FIELD_ERROR_MESSAGES;

/** Message quand l'API ne répond pas (réseau coupé, serveur arrêté, CORS refusé). */
export const NETWORK_ERROR_MESSAGE =
  'Le serveur ne répond pas. Vérifiez la connexion internet, puis réessayez.';

/** Message d'une erreur inconnue (code absent ou nouveau). */
export const UNKNOWN_ERROR_MESSAGE = 'Une erreur est survenue. Réessayez dans un instant.';

export function isApiErrorCode(value: unknown): value is ApiErrorCode {
  return typeof value === 'string' && Object.hasOwn(API_ERROR_MESSAGES, value);
}

export function isFieldErrorCode(value: unknown): value is FieldErrorCode {
  return typeof value === 'string' && Object.hasOwn(FIELD_ERROR_MESSAGES, value);
}

/** Phrase d'un code de champ (code inconnu : « Valeur incorrecte. »). */
export function fieldErrorMessage(code: string): string {
  return isFieldErrorCode(code) ? FIELD_ERROR_MESSAGES[code] : FIELD_ERROR_MESSAGES.INVALID_VALUE;
}
