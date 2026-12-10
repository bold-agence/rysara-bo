import { invitationErrors } from './invitation-form';

const valid = {
  firstName: 'Fatou',
  lastName: 'Ba',
  email: 'fatou.ba@example.com',
  phone: '',
};

describe('invitation form', () => {
  it('accepts the fields of the API, the phone being optional', () => {
    expect(invitationErrors(valid)).toEqual({});
    expect(invitationErrors({ ...valid, phone: '+221 77 000 00 00' })).toEqual({});
    expect(invitationErrors({ ...valid, phone: '01.23.45.67.89' })).toEqual({});
  });

  it('asks for each missing or wrong field', () => {
    expect(
      invitationErrors({ firstName: ' ', lastName: '', email: 'fatou', phone: 'abc' }),
    ).toEqual({
      firstName: 'Indiquez le prénom.',
      lastName: 'Indiquez le nom.',
      email: 'Adresse e-mail invalide.',
      phone: 'Numéro de téléphone invalide.',
    });
  });

  it('applies the lengths of the API', () => {
    const long = 'a'.repeat(101);
    expect(invitationErrors({ ...valid, firstName: long, lastName: long })).toEqual({
      firstName: '100 caractères au plus.',
      lastName: '100 caractères au plus.',
    });
    expect(invitationErrors({ ...valid, phone: '1'.repeat(31) }).phone).toBeDefined();
  });
});
