import { TestBed } from '@angular/core/testing';
import { ExtrasApi } from '../../core/extras/extras-api';
import { AdminExtra } from '../../core/extras/extras.model';
import { ApiError } from '../../core/http/api-error';
import { fakeExtrasApi, testSpa, testTransfer } from '../../testing/extras-fakes';
import { polyfillDialog } from '../../testing/users-fakes';
import { ExtraFormDialogComponent, ExtraSaved } from './extra-form-dialog.component';

describe('ExtraFormDialogComponent', () => {
  let api: ReturnType<typeof fakeExtrasApi>;

  beforeAll(() => polyfillDialog());

  beforeEach(() => {
    api = fakeExtrasApi();
  });

  afterEach(() => document.querySelectorAll('dialog').forEach((element) => element.remove()));

  async function render(extra: AdminExtra | null = null) {
    TestBed.configureTestingModule({
      imports: [ExtraFormDialogComponent],
      providers: [{ provide: ExtrasApi, useValue: api }],
    });
    const fixture = TestBed.createComponent(ExtraFormDialogComponent);
    fixture.componentRef.setInput('extra', extra);
    document.body.appendChild(fixture.nativeElement);
    const saved: ExtraSaved[] = [];
    let closed = 0;
    fixture.componentInstance.saved.subscribe((value) => saved.push(value));
    fixture.componentInstance.closed.subscribe(() => closed++);
    const settle = async () => {
      for (let i = 0; i < 3; i++) {
        await fixture.whenStable();
      }
    };
    await settle();
    const host = fixture.nativeElement as HTMLElement;
    const inputs = () => [...host.querySelectorAll<HTMLInputElement>('input.in')];
    const type = (index: number, value: string) => {
      const input = inputs()[index];
      if (!input) {
        throw new Error(`input ${index} missing`);
      }
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };
    const onRequest = () => host.querySelector<HTMLInputElement>('.on-request input');
    const submit = () => host.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
    const errors = () =>
      [...host.querySelectorAll('.field .form-error')].map((element) =>
        element.textContent?.trim(),
      );
    return {
      host,
      settle,
      inputs,
      type,
      onRequest,
      submit,
      errors,
      saved,
      closedCount: () => closed,
    };
  }

  it('shows the fields of the template', async () => {
    const { host, inputs } = await render();
    expect(host.textContent).toContain('Ajouter un service');
    expect(host.textContent).toContain('Ajouter le service');
    expect(
      [...host.querySelectorAll('.field .lbl')].map((label) => label.textContent?.trim()),
    ).toEqual([
      'Nom (français)',
      'Nom (anglais)',
      'Précision (français)',
      'Précision (anglais)',
      'Prix (FCFA)',
      'Facturation',
    ]);
    expect(inputs()[0]?.placeholder).toBe('Ex. : Transfert hôtel → aéroport');
    expect(
      [...host.querySelectorAll('option')].map((option) => option.textContent?.trim()),
    ).toEqual(['Forfait (une fois par séjour)', 'Par nuit', 'Par jour (selon les jours utilisés)']);
    expect(host.querySelector('.on-request')?.textContent?.trim()).toBe(
      'Sur demande (sans prix affiché)',
    );
  });

  it('checks the fields before sending and shows each error under its field', async () => {
    const { submit, settle, errors } = await render();
    submit();
    await settle();
    expect(api.create).not.toHaveBeenCalled();
    expect(errors()).toEqual(Array(5).fill('Ce champ est obligatoire.'));
  });

  it('keeps digits only in the price, and greys it out for « sur demande »', async () => {
    const { inputs, type, onRequest, settle } = await render();
    type(4, '35 000 F');
    await settle();
    expect(inputs()[4]?.value).toBe('35000');
    onRequest()?.click();
    await settle();
    expect(inputs()[4]?.disabled).toBe(true);
    expect(inputs()[4]?.value).toBe('');
  });

  it('creates a « sur demande » service without a price', async () => {
    const { type, onRequest, submit, settle, saved } = await render();
    ['Massage', 'Massage', 'En chambre', 'In the room'].forEach((value, index) =>
      type(index, value),
    );
    onRequest()?.click();
    api.create.mockResolvedValue(testSpa({ id: 9 }));
    await settle();
    submit();
    await settle();
    expect(api.create).toHaveBeenCalledWith({
      nameFr: 'Massage',
      nameEn: 'Massage',
      descriptionFr: 'En chambre',
      descriptionEn: 'In the room',
      billing: 'FLAT',
      onRequest: true,
      price: null,
    });
    expect(saved).toEqual([{ extra: testSpa({ id: 9 }), created: true }]);
  });

  it('closes without a request when nothing changed', async () => {
    const { submit, settle, closedCount } = await render(testTransfer());
    submit();
    await settle();
    expect(api.update).not.toHaveBeenCalled();
    expect(closedCount()).toBe(1);
  });

  it('shows the API field errors under the right field', async () => {
    const { type, submit, settle, errors, host } = await render(testTransfer());
    type(1, 'Shuttle');
    api.update.mockRejectedValue(
      new ApiError(400, 'VALIDATION_FAILED', { nameEn: 'TOO_LONG', price: 'NOT_APPLICABLE' }),
    );
    await settle();
    submit();
    await settle();
    expect(errors()).toEqual(['Ce texte est trop long.', "Ce champ ne s'applique pas ici."]);
    expect(host.querySelector('.panel__error')?.textContent?.trim()).toBe(
      'Vérifiez les champs signalés.',
    );
  });

  it('shows a refusal of the whole request in the window', async () => {
    const { type, submit, settle, host } = await render();
    ['Bus', 'Bus', 'Navette', 'Shuttle', '5000'].forEach((value, index) => type(index, value));
    api.create.mockRejectedValue(new ApiError(409, 'TOO_MANY_EXTRAS'));
    await settle();
    submit();
    await settle();
    expect(host.querySelector('.panel__error')?.textContent?.trim()).toBe(
      'Le nombre maximal de services est atteint.',
    );
  });
});
