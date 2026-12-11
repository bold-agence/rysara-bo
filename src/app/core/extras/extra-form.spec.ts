import { testDriver, testSpa, testTransfer } from '../../testing/extras-fakes';
import {
  EXTRA_LIMITS,
  createExtraRequest,
  emptyExtraForm,
  extraPrice,
  toExtraForm,
  updateExtraRequest,
  validateExtraForm,
  viewFromParams,
  viewToParams,
} from './extra-form';

const NBSP = '\u00a0';

describe('extra form', () => {
  const filled = {
    ...emptyExtraForm(),
    nameFr: ' Transfert aéroport ',
    nameEn: 'Airport transfer',
    descriptionFr: 'Aller simple',
    descriptionEn: 'One way',
    price: '35000',
  };

  it('labels the price like the site, from the API amount', () => {
    expect(extraPrice(testTransfer())).toBe(`35${NBSP}000${NBSP}FCFA`);
    expect(extraPrice(testDriver())).toBe(`25${NBSP}000${NBSP}FCFA / jour`);
    expect(extraPrice(testTransfer({ billing: 'PER_NIGHT' }))).toBe(
      `35${NBSP}000${NBSP}FCFA / nuit`,
    );
    expect(extraPrice(testSpa())).toBe('Sur demande');
  });

  it('checks the same rules as the API', () => {
    expect(validateExtraForm(filled)).toEqual({});
    expect(validateExtraForm(emptyExtraForm())).toEqual({
      nameFr: 'REQUIRED',
      nameEn: 'REQUIRED',
      descriptionFr: 'REQUIRED',
      descriptionEn: 'REQUIRED',
      price: 'REQUIRED',
    });
    expect(
      validateExtraForm({
        ...filled,
        nameEn: 'x'.repeat(EXTRA_LIMITS.name + 1),
        descriptionFr: 'x'.repeat(EXTRA_LIMITS.description + 1),
      }),
    ).toEqual({ nameEn: 'TOO_LONG', descriptionFr: 'TOO_LONG' });
    expect(validateExtraForm({ ...filled, price: '0' })).toEqual({ price: 'TOO_SMALL' });
    expect(validateExtraForm({ ...filled, price: '100000001' })).toEqual({ price: 'TOO_LARGE' });
    expect(validateExtraForm({ ...filled, price: '12.5' })).toEqual({ price: 'MUST_BE_INTEGER' });
    // Sur demande : pas de prix à saisir.
    expect(validateExtraForm({ ...filled, price: '', onRequest: true })).toEqual({});
  });

  it('builds the creation request', () => {
    expect(createExtraRequest(filled)).toEqual({
      nameFr: 'Transfert aéroport',
      nameEn: 'Airport transfer',
      descriptionFr: 'Aller simple',
      descriptionEn: 'One way',
      billing: 'FLAT',
      onRequest: false,
      price: 35000,
    });
    expect(createExtraRequest({ ...filled, onRequest: true, price: '' }).price).toBeNull();
  });

  it('sends only what changed', () => {
    const extra = testTransfer();
    const form = toExtraForm(extra);
    expect(form.price).toBe('35000');
    expect(updateExtraRequest(extra, form)).toBeNull();
    expect(updateExtraRequest(extra, { ...form, nameEn: ' Shuttle ' })).toEqual({
      nameEn: 'Shuttle',
    });
    expect(updateExtraRequest(extra, { ...form, price: '40000', billing: 'PER_NIGHT' })).toEqual({
      price: 40000,
      billing: 'PER_NIGHT',
    });
    // Passer « sur demande » : pas de prix envoyé (l'API l'efface).
    expect(updateExtraRequest(extra, { ...form, onRequest: true, price: '' })).toEqual({
      onRequest: true,
    });
    // Revenir à un prix : onRequest faux et le prix.
    const spa = testSpa();
    expect(
      updateExtraRequest(spa, { ...toExtraForm(spa), onRequest: false, price: '20000' }),
    ).toEqual({ onRequest: false, price: 20000 });
  });

  it('keeps the chosen tab in the address', () => {
    expect(viewFromParams({})).toBe('list');
    expect(viewFromParams({ vue: 'apercu' })).toBe('preview');
    expect(viewFromParams({ vue: 'autre' })).toBe('list');
    expect(viewToParams('preview')).toEqual({ vue: 'apercu' });
    expect(viewToParams('list')).toEqual({ vue: null });
  });
});
