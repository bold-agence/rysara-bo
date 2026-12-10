import { ApiError } from '../http/api-error';
import { extraFieldMessage, refusalMessage, reservationFieldMessage } from './reservation-errors';

describe('reservation refusals', () => {
  it('explains the e-mail choice refused outside a confirmed reservation', () => {
    expect(reservationFieldMessage('sendEmail', 'NOT_APPLICABLE')).toBe(
      "Pas d'e-mail au client ici : il n'est proposé que pour une réservation confirmée.",
    );
    expect(reservationFieldMessage('source', 'NOT_APPLICABLE')).toBe(
      'Une demande du site garde la provenance « Site ».',
    );
    expect(reservationFieldMessage('sendEmail', 'NO_GUEST_EMAIL')).toContain("pas d'adresse");
    expect(reservationFieldMessage('amount', 'TOO_LARGE')).toBe('Montant : valeur trop grande.');
  });

  it('explains the errors of a service line', () => {
    expect(extraFieldMessage('extras.0.days', 'TOO_LARGE')).toBe('Jours : valeur trop grande.');
    expect(extraFieldMessage('extras.0.days', 'NOT_APPLICABLE')).toContain(
      "n'est pas facturé à la journée",
    );
    expect(extraFieldMessage('extras.1.code', 'UNKNOWN_EXTRA')).toBe("Ce service n'existe plus.");
  });

  it('names the refused fields instead of « Certains champs sont à corriger »', () => {
    const refused = new ApiError(400, 'VALIDATION_FAILED', { sendEmail: 'NOT_APPLICABLE' });
    expect(refusalMessage(refused)).toBe(
      "Pas d'e-mail au client ici : il n'est proposé que pour une réservation confirmée.",
    );
    const shown = new ApiError(400, 'VALIDATION_FAILED', { body: 'REQUIRED' });
    expect(refusalMessage(shown, (field) => field === 'body')).toBe('Corrigez le champ indiqué.');
    expect(refusalMessage(new ApiError(409, 'WEBSITE_RESERVATION'))).toBe(
      'Une demande du site ne se supprime pas : refusez-la ou annulez-la.',
    );
  });
});
