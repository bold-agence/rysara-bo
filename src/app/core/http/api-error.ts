import { HttpErrorResponse } from '@angular/common/http';
import {
  API_ERROR_MESSAGES,
  ApiErrorCode,
  NETWORK_ERROR_MESSAGE,
  UNKNOWN_ERROR_MESSAGE,
  fieldErrorMessage,
  isApiErrorCode,
} from './error-messages';

/**
 * Erreur d'un appel à l'API, lue dans la réponse `{ statusCode, code, message, errors? }`.
 * - `code` : code stable de l'API, `NETWORK_ERROR` si l'API n'a pas répondu, `UNKNOWN_ERROR` sinon ;
 * - `fields` : codes d'erreur par champ (réponse VALIDATION_FAILED), ex. `{ email: 'INVALID_EMAIL' }` ;
 * - `conflicts` : les nuits en cause d'un refus « tout ou rien » (NOT_ENOUGH_ROOMS…) ;
 * - `message` : la phrase française à afficher.
 */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode | 'NETWORK_ERROR' | 'UNKNOWN_ERROR',
    readonly fields: Readonly<Record<string, string>> = {},
    readonly conflicts: readonly Readonly<Record<string, string | number>>[] = [],
  ) {
    super(messageOf(code));
    this.name = 'ApiError';
  }

  /** Phrase française de l'erreur d'un champ, ou null si ce champ n'a pas d'erreur. */
  fieldMessage(field: string): string | null {
    const code = this.fields[field];
    return code === undefined ? null : fieldErrorMessage(code);
  }
}

function messageOf(code: ApiError['code']): string {
  if (code === 'NETWORK_ERROR') {
    return NETWORK_ERROR_MESSAGE;
  }
  if (code === 'UNKNOWN_ERROR') {
    return UNKNOWN_ERROR_MESSAGE;
  }
  return API_ERROR_MESSAGES[code];
}

/** Convertit une erreur HTTP (ou toute autre) en ApiError. */
export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) {
    return error;
  }
  if (!(error instanceof HttpErrorResponse)) {
    return new ApiError(0, 'UNKNOWN_ERROR');
  }
  if (error.status === 0) {
    return new ApiError(0, 'NETWORK_ERROR');
  }
  const body: unknown = error.error;
  if (typeof body !== 'object' || body === null) {
    return new ApiError(error.status, 'UNKNOWN_ERROR');
  }
  const { code, errors, conflicts } = body as Record<string, unknown>;
  return new ApiError(
    error.status,
    isApiErrorCode(code) ? code : 'UNKNOWN_ERROR',
    readFieldErrors(errors),
    readConflicts(conflicts),
  );
}

function readFieldErrors(errors: unknown): Record<string, string> {
  if (typeof errors !== 'object' || errors === null) {
    return {};
  }
  const fields: Record<string, string> = {};
  for (const [field, code] of Object.entries(errors)) {
    if (typeof code === 'string') {
      fields[field] = code;
    }
  }
  return fields;
}

function readConflicts(conflicts: unknown): Record<string, string | number>[] {
  if (!Array.isArray(conflicts)) {
    return [];
  }
  return conflicts.filter(
    (conflict): conflict is Record<string, string | number> =>
      typeof conflict === 'object' && conflict !== null,
  );
}
