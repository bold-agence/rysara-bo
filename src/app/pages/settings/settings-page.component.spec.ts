import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { ApiError } from '../../core/http/api-error';
import { SettingsApi } from '../../core/settings/settings-api';
import { ToastService } from '../../core/ui/toast.service';
import { fakeSettingsApi, testSettings } from '../../testing/settings-fakes';
import { polyfillDialog } from '../../testing/users-fakes';
import { SettingsPageComponent } from './settings-page.component';

describe('SettingsPageComponent', () => {
  let api: ReturnType<typeof fakeSettingsApi>;

  beforeAll(() => polyfillDialog());

  beforeEach(() => {
    api = fakeSettingsApi();
  });

  afterEach(() => document.querySelectorAll('dialog').forEach((element) => element.remove()));

  async function render(url = '/settings') {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'settings', component: SettingsPageComponent }]),
        { provide: SettingsApi, useValue: api },
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url);
    const settle = async () => {
      for (let i = 0; i < 3; i++) {
        await harness.fixture.whenStable();
      }
    };
    await settle();
    const host = harness.routeNativeElement as HTMLElement;
    const component = harness.routeDebugElement?.componentInstance as SettingsPageComponent;
    const field = <T extends HTMLInputElement | HTMLTextAreaElement = HTMLInputElement>(
      label: string,
    ) =>
      [...host.querySelectorAll('.field')]
        .find((element) => element.querySelector('.lbl')?.textContent?.trim() === label)
        ?.querySelector<T>('input, textarea') ?? null;
    const type = async (label: string, value: string) => {
      const element = field(label);
      if (!element) {
        throw new Error(`field ${label} missing`);
      }
      element.value = value;
      element.dispatchEvent(new Event('input'));
      await settle();
    };
    const tab = (label: string) =>
      [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((button) =>
        button.textContent?.replace(/\s+/g, ' ').trim().startsWith(label),
      );
    const button = (label: string) =>
      [...host.querySelectorAll<HTMLButtonElement>('button')].find(
        (element) => element.textContent?.trim() === label,
      );
    const dialog = () => document.querySelector<HTMLDialogElement>('dialog[open]');
    const errors = () =>
      [...host.querySelectorAll('.field .form-error')].map((element) =>
        element.textContent?.trim(),
      );
    return {
      harness,
      host,
      component,
      settle,
      field,
      type,
      tab,
      button,
      dialog,
      errors,
      status: () => host.querySelector('.save-bar__status')?.textContent?.trim(),
      router: TestBed.inject(Router),
      toast: TestBed.inject(ToastService),
    };
  }

  it('shows the hotel tab first, with the saved values and what the e-mail receives', async () => {
    const { host, field, tab, status } = await render();
    expect(host.querySelector('h1')?.textContent).toContain('Paramètres');
    expect(tab('Hôtel')?.getAttribute('aria-selected')).toBe('true');
    expect(field("Nom de l'hôtel")?.value).toBe('Hôtel de test');
    expect(field('WhatsApp')?.value).toBe('+221 70 000 00 00');
    expect(field("E-mail de l'hôtel")?.value).toBe('reception@example.com');
    expect(field('Arrivée à partir de')?.value).toBe('15:00');
    expect(host.textContent).toContain(
      'Reçoit les e-mails « Nouvelle demande » et « Nouveau message »',
    );
    expect(status()).toBe('Aucune modification');
    expect(host.querySelector<HTMLButtonElement>('.save-bar .btn-w')?.disabled).toBe(true);
  });

  it('keeps the e-mail tab in the address and previews the letter with labels', async () => {
    const { host, tab, settle, router, type } = await render();
    tab('E-mail de confirmation')?.click();
    await settle();
    expect(router.url).toBe('/settings?vue=email');
    const preview = () => host.querySelector('.mail__text')?.textContent ?? '';
    expect(preview()).toContain('Bonjour [Prénom du client],');
    expect(preview()).toContain('[Récapitulatif du séjour]');
    expect(host.querySelector('.mail__row dd')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Votre séjour [Référence de la réservation] est confirmé',
    );
    // Aperçu en direct.
    await type('Lettre (français)', 'Merci {lastName}');
    expect(preview()).toBe('Merci [Nom du client]');

    tab('English')?.click();
    await settle();
    expect(preview()).toContain('Dear [Prénom du client],');
  });

  it('opens the e-mail tab from the address', async () => {
    const { tab, field } = await render('/settings?vue=email');
    expect(tab('E-mail de confirmation')?.classList).toContain('is-on');
    expect(field('Objet (français)')?.value).toBe('Votre séjour {reference} est confirmé');
  });

  it('inserts a variable at the cursor; summary is not offered in the subject', async () => {
    const { host, settle, field } = await render('/settings?vue=email');
    const letter = field<HTMLTextAreaElement>('Lettre (français)');
    letter?.focus();
    letter?.setSelectionRange(7, 7);
    letter?.dispatchEvent(new Event('focus'));
    await settle();
    host
      .querySelector<HTMLButtonElement>('[aria-label="Insérer « Nom du client » dans la lettre"]')
      ?.click();
    await settle();
    expect(
      field<HTMLTextAreaElement>('Lettre (français)')?.value.startsWith(
        'Bonjour{lastName} {firstName}',
      ),
    ).toBe(true);

    field('Objet (français)')?.dispatchEvent(new Event('focus'));
    await settle();
    const summary = host.querySelector<HTMLButtonElement>(
      '[aria-label="Insérer « Récapitulatif du séjour » dans l\'objet"]',
    );
    expect(summary?.disabled).toBe(true);
  });

  it('checks before saving and opens the tab of the first error', async () => {
    const { type, button, settle, errors, status, tab, dialog, router } = await render();
    await type('Téléphone', 'abc');
    await type('WhatsApp', '');
    tab('E-mail de confirmation')?.click();
    await settle();
    tab('English')?.click();
    await settle();
    await type('Objet (anglais)', 'Stay {summary}');
    button('Enregistrer')?.click();
    await settle();
    expect(api.update).not.toHaveBeenCalled();
    expect(dialog()).toBeNull();
    expect(status()).toBe('Corrigez les champs signalés.');
    // Erreurs dans les deux onglets : celui de la première (Hôtel) s'ouvre.
    expect(router.url).toBe('/settings');
    expect(errors()).toEqual(['Numéro de téléphone invalide.']);
    expect(tab('E-mail de confirmation')?.querySelector('.dot')).not.toBeNull();
  });

  it('shows a recap before → after, then saves only the changes', async () => {
    const { type, button, settle, dialog, toast, status } = await render();
    const show = vi.spyOn(toast, 'show');
    await type('WhatsApp', '');
    await type('Départ avant', '11:00');
    expect(status()).toBe('Modifications non enregistrées');
    button('Enregistrer')?.click();
    await settle();
    expect(api.update).not.toHaveBeenCalled();
    const text = dialog()?.textContent?.replace(/\s+/g, ' ') ?? '';
    expect(text).toContain('Enregistrer 2 modifications ?');
    const cells = (selector: string) =>
      [...(dialog()?.querySelectorAll(selector) ?? [])].map((cell) => cell.textContent?.trim());
    expect(cells('.change .lbl')).toEqual(['WhatsApp', 'Départ avant']);
    expect(cells('.change__before')).toEqual(['+221 70 000 00 00', '12:00']);
    expect(cells('.change__after')).toEqual(['Aucun', '11:00']);
    expect(text).toContain('+221 70 000 00 00 → devient Aucun');
    // Pas de ressaisie : l'e-mail ne change pas.
    expect(dialog()?.querySelector('.key-change')).toBeNull();

    api.update.mockResolvedValue(testSettings({ whatsapp: null, checkOutTime: '11:00' }));
    dialog()?.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
    await settle();
    expect(api.update).toHaveBeenCalledWith({ whatsapp: null, checkOutTime: '11:00' });
    expect(dialog()).toBeNull();
    expect(show).toHaveBeenCalledWith('Paramètres enregistrés');
    expect(status()).toBe('Aucune modification');
  });

  it('asks to type the new hotel e-mail again before saving it', async () => {
    const { type, button, settle, dialog } = await render();
    await type("E-mail de l'hôtel", 'Accueil@Example.com');
    button('Enregistrer')?.click();
    await settle();
    const submit = () => dialog()?.querySelector<HTMLButtonElement>('button[type="submit"]');
    expect(dialog()?.textContent).toContain('accueil@example.com');
    expect(dialog()?.textContent).toContain('reçoit les e-mails « Nouvelle demande »');
    expect(submit()?.disabled).toBe(true);

    const retype = dialog()?.querySelector<HTMLInputElement>('.key-change input');
    if (!retype) {
      throw new Error('retype field missing');
    }
    retype.value = 'acceuil@example.com';
    retype.dispatchEvent(new Event('input'));
    await settle();
    expect(dialog()?.textContent).toContain('Les deux adresses ne sont pas les mêmes.');
    expect(submit()?.disabled).toBe(true);

    retype.value = 'accueil@example.com';
    retype.dispatchEvent(new Event('input'));
    await settle();
    expect(submit()?.disabled).toBe(false);
    api.update.mockResolvedValue(testSettings({ email: 'accueil@example.com' }));
    submit()?.click();
    await settle();
    expect(api.update).toHaveBeenCalledWith({ email: 'accueil@example.com' });
  });

  it('puts the API field errors under the right field, in the right tab and language', async () => {
    const { type, button, settle, dialog, errors, router, status, tab } =
      await render('/settings?vue=email');
    await type('Objet (français)', 'Séjour confirmé');
    button('Enregistrer')?.click();
    await settle();
    api.update.mockRejectedValue(
      new ApiError(400, 'VALIDATION_FAILED', { confirmationSubjectEn: 'UNKNOWN_VARIABLE' }),
    );
    dialog()?.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
    await settle();
    expect(dialog()).toBeNull();
    expect(router.url).toBe('/settings?vue=email');
    // L'erreur est dans la lettre anglaise : l'onglet English s'ouvre.
    expect(tab('English')?.getAttribute('aria-selected')).toBe('true');
    expect(errors()).toEqual(['Ce texte contient une variable inconnue.']);
    expect(status()).toBe('Rien n’a été enregistré : corrigez les champs signalés.');
  });

  it('keeps a refusal of the whole request in the recap window', async () => {
    const { type, button, settle, dialog } = await render();
    await type('Adresse', 'Autre adresse');
    button('Enregistrer')?.click();
    await settle();
    api.update.mockRejectedValue(new ApiError(0, 'NETWORK_ERROR'));
    dialog()?.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
    await settle();
    expect(dialog()?.querySelector('[role="alert"]')).not.toBeNull();
  });

  it('cancels the changes, and asks before leaving with unsaved changes', async () => {
    const { type, button, field, component, settle, dialog } = await render();
    await type('Adresse', 'Autre adresse');
    button('Annuler')?.click();
    await settle();
    expect(field('Adresse')?.value).toBe('1, rue de l’Exemple, Dakar');
    expect(component.canLeave()).toBe(true);

    await type('Adresse', 'Autre adresse');
    const answer = component.canLeave() as Promise<boolean>;
    await settle();
    expect(dialog()?.textContent).toContain('Quitter sans enregistrer ?');
    dialog()?.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
    expect(await answer).toBe(true);
  });

  it('offers to try again when the settings cannot be read', async () => {
    api.get.mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR'));
    const { host, settle, field } = await render();
    expect(host.querySelector('.load-error')?.textContent).toContain(
      "Les paramètres n'ont pas pu être chargés.",
    );
    host.querySelector<HTMLButtonElement>('.load-error button')?.click();
    await settle();
    expect(field("Nom de l'hôtel")?.value).toBe('Hôtel de test');
  });
});
