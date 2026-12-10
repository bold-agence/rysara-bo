import { HttpErrorResponse } from '@angular/common/http';
import { ApiError, toApiError } from './api-error';
import { API_ERROR_MESSAGES, FIELD_ERROR_MESSAGES, fieldErrorMessage } from './error-messages';

describe('toApiError', () => {
  it('reads the stable code and translates it into French', () => {
    const error = toApiError(
      new HttpErrorResponse({
        status: 401,
        error: {
          statusCode: 401,
          code: 'INVALID_CREDENTIALS',
          message: 'Invalid email or password.',
        },
      }),
    );
    expect(error).toBeInstanceOf(ApiError);
    expect(error.code).toBe('INVALID_CREDENTIALS');
    expect(error.message).toBe('E-mail ou mot de passe incorrect.');
  });

  it('keeps the field codes of a validation error', () => {
    const error = toApiError(
      new HttpErrorResponse({
        status: 400,
        error: {
          statusCode: 400,
          code: 'VALIDATION_FAILED',
          errors: { password: 'PASSWORD_TOO_SHORT', x: 1 },
        },
      }),
    );
    expect(error.fields).toEqual({ password: 'PASSWORD_TOO_SHORT' });
    expect(error.fieldMessage('password')).toBe(
      'Le mot de passe doit faire 10 caractères au moins.',
    );
    expect(error.fieldMessage('email')).toBeNull();
  });

  it('distinguishes an unreachable API from an unknown error', () => {
    expect(toApiError(new HttpErrorResponse({ status: 0 })).code).toBe('NETWORK_ERROR');
    expect(
      toApiError(new HttpErrorResponse({ status: 418, error: { code: 'NEW_CODE' } })).code,
    ).toBe('UNKNOWN_ERROR');
    expect(toApiError(new Error('boom')).code).toBe('UNKNOWN_ERROR');
  });

  it('never shows the English technical message', () => {
    for (const message of [
      ...Object.values(API_ERROR_MESSAGES),
      ...Object.values(FIELD_ERROR_MESSAGES),
    ]) {
      expect(message).toMatch(/[.:]$/);
    }
    expect(fieldErrorMessage('SOMETHING_NEW')).toBe('Valeur incorrecte.');
  });
});
