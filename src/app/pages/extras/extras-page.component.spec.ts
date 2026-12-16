import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { ExtrasApi } from '../../core/extras/extras-api';
import { AdminExtra } from '../../core/extras/extras.model';
import { ApiError } from '../../core/http/api-error';
import { ToastService } from '../../core/ui/toast.service';
import { fakeExtrasApi, testDriver, testSpa, testTransfer } from '../../testing/extras-fakes';
import { polyfillDialog } from '../../testing/users-fakes';
import { ExtrasPageComponent } from './extras-page.component';

// text() ramène les espaces insécables des montants à des espaces simples.
describe('ExtrasPageComponent', () => {
  let api: ReturnType<typeof fakeExtrasApi>;

  beforeAll(() => polyfillDialog());

  beforeEach(() => {
    api = fakeExtrasApi();
  });

  async function render(url = '/extras') {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'extras', component: ExtrasPageComponent }]),
        { provide: ExtrasApi, useValue: api },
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
    const text = (selector: string) =>
      [...host.querySelectorAll(selector)].map((element) =>
        element.textContent?.replace(/\s+/g, ' ').trim(),
      );
    const byLabel = <T extends HTMLElement>(label: string) =>
      host.querySelector<T>(`[aria-label="${label}"]`);
    const checkboxes = () => [...host.querySelectorAll<HTMLInputElement>('.extra input')];
    const dialog = () => document.querySelector<HTMLDialogElement>('dialog[open]');
    const submitDialog = () =>
      dialog()?.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
    const tab = (label: string) =>
      [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(
        (button) => button.textContent?.trim() === label,
      );
    return {
      harness,
      host,
      settle,
      text,
      byLabel,
      checkboxes,
      dialog,
      submitDialog,
      tab,
      router: TestBed.inject(Router),
      toast: TestBed.inject(ToastService),
    };
  }

  afterEach(() => document.querySelectorAll('dialog').forEach((element) => element.remove()));

  it('lists every service like the template, with the API prices', async () => {
    const { host, text, checkboxes } = await render();
    expect(text('h1')).toEqual(['Services']);
    expect(text('.extra__fr')).toEqual([
      'Transfert aéroport',
      'Voiture avec chauffeur',
      'Massage en chambre',
    ]);
    expect(text('.extra__en')).toEqual([
      'Airport transfer · Aller simple, par chambre',
      'Car with driver · Selon les jours utilisés',
      'In-room massage · Confirmé par l’hôtel',
    ]);
    expect(text('.extra__price')).toEqual([`35 000 FCFA`, `25 000 FCFA / jour`, 'Sur demande']);
    expect(text('.extra__online')).toEqual(['En ligne', 'Masqué', 'En ligne']);
    expect(checkboxes().map((box) => box.checked)).toEqual([true, false, true]);
    expect(host.querySelectorAll('.extra.is-hidden')).toHaveLength(1);
    expect(text('.extras__count')).toEqual([
      "2 en ligne sur 3 : seuls les services en ligne apparaissent à l'étape 1 de la réservation.",
    ]);
  });

  it('shows the empty state of the template', async () => {
    api.list.mockResolvedValueOnce([]);
    const { text } = await render();
    expect(text('.extras__empty')).toEqual([
      'Aucun service. Cliquez sur « + Ajouter un service ».',
    ]);
  });

  it('switches to the site preview and keeps the tab in the address', async () => {
    const { host, settle, tab, router, text } = await render();
    expect(tab('Services')?.getAttribute('aria-selected')).toBe('true');
    expect(host.querySelector('ry-extras-preview')).toBeNull();

    tab('Aperçu sur le site')?.click();
    await settle();
    expect(router.url).toBe('/extras?vue=apercu');
    expect(tab('Aperçu sur le site')?.getAttribute('aria-selected')).toBe('true');
    expect(host.querySelector('.extra')).toBeNull();
    // Services en ligne seulement, dans l'ordre.
    expect(text('.svc__txt b')).toEqual(['Transfert aéroport', 'Massage en chambre']);

    tab('Services')?.click();
    await settle();
    expect(router.url).toBe('/extras');
    expect(host.querySelectorAll('.extra')).toHaveLength(3);
  });

  it('opens directly on the preview from the address', async () => {
    const { host, tab } = await render('/extras?vue=apercu');
    expect(tab('Aperçu sur le site')?.classList).toContain('is-on');
    expect(host.querySelector('ry-extras-preview')).not.toBeNull();
  });

  it('moves a service at once and saves the new order', async () => {
    const { byLabel, settle, text, toast } = await render();
    api.reorder.mockResolvedValue([testDriver(), testTransfer(), testSpa()]);
    const show = vi.spyOn(toast, 'show');
    expect(byLabel<HTMLButtonElement>('Monter Transfert aéroport dans la liste')?.disabled).toBe(
      true,
    );
    expect(byLabel<HTMLButtonElement>('Descendre Massage en chambre dans la liste')?.disabled).toBe(
      true,
    );
    byLabel<HTMLButtonElement>('Descendre Transfert aéroport dans la liste')?.click();
    await settle();
    expect(api.reorder).toHaveBeenCalledWith([2, 1, 3]);
    expect(text('.extra__fr')[0]).toBe('Voiture avec chauffeur');
    expect(show).toHaveBeenCalledWith('Transfert aéroport déplacé en position 2');
  });

  it('puts the order back when the API refuses it', async () => {
    const { byLabel, settle, text, host } = await render();
    api.reorder.mockRejectedValue(new ApiError(400, 'INVALID_ORDER'));
    byLabel<HTMLButtonElement>('Descendre Transfert aéroport dans la liste')?.click();
    await settle();
    expect(text('.extra__fr')[0]).toBe('Transfert aéroport');
    expect(host.querySelector('[role="alert"]')).not.toBeNull();
  });

  describe('with more than 10 services', () => {
    const twelve = () =>
      Array.from({ length: 12 }, (_, index) =>
        testTransfer({ id: index + 1, nameFr: `Service ${index + 1}` }),
      );

    beforeEach(() => {
      api.list.mockResolvedValue(twelve());
      // L'API renvoie la liste dans l'ordre reçu.
      api.reorder.mockImplementation((ids) =>
        Promise.resolve(ids.map((id) => testTransfer({ id, nameFr: `Service ${id}` }))),
      );
    });

    it('shows 10 services per page, with the shared pager', async () => {
      const { host, text, settle, router } = await render();
      expect(text('.extra__fr')).toHaveLength(10);
      expect(text('.pager__range')).toEqual(['1–10 sur 12 services']);
      expect(host.querySelector('nav.pager')?.getAttribute('aria-label')).toBe(
        'Pages des services',
      );
      host.querySelector<HTMLButtonElement>('[aria-label="Page 2"]')?.click();
      await settle();
      expect(router.url).toBe('/extras?page=2');
      expect(text('.extra__fr')).toEqual(['Service 11', 'Service 12']);
      // Le compte porte sur toute la liste, pas sur la page.
      expect(text('.extras__count')[0]).toContain('sur 12');
    });

    it('sends the last service of a page down to the top of the next one', async () => {
      const { byLabel, settle, text, router } = await render();
      byLabel<HTMLButtonElement>('Descendre Service 10 dans la liste')?.click();
      await settle();
      expect(api.reorder).toHaveBeenCalledWith([1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 10, 12]);
      expect(router.url).toBe('/extras?page=2');
      expect(text('.extra__fr')).toEqual(['Service 10', 'Service 12']);
      expect(document.activeElement?.getAttribute('aria-label')).toBe(
        'Descendre Service 10 dans la liste',
      );
    });

    it('sends the first service of a page up to the end of the previous one', async () => {
      const { byLabel, settle, text, router } = await render('/extras?page=2');
      expect(byLabel<HTMLButtonElement>('Monter Service 11 dans la liste')?.disabled).toBe(false);
      byLabel<HTMLButtonElement>('Monter Service 11 dans la liste')?.click();
      await settle();
      expect(api.reorder).toHaveBeenCalledWith([1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 10, 12]);
      expect(router.url).toBe('/extras');
      expect(text('.extra__fr').at(-1)).toBe('Service 11');
      expect(document.activeElement?.getAttribute('aria-label')).toBe(
        'Monter Service 11 dans la liste',
      );
    });

    it('greys the arrows only at the ends of the whole list', async () => {
      const { byLabel } = await render('/extras?page=2');
      expect(byLabel<HTMLButtonElement>('Descendre Service 12 dans la liste')?.disabled).toBe(true);
      expect(byLabel<HTMLButtonElement>('Descendre Service 11 dans la liste')?.disabled).toBe(
        false,
      );
    });

    it('goes back to the page it left when the API refuses the order', async () => {
      api.reorder.mockRejectedValue(new ApiError(400, 'INVALID_ORDER'));
      const { byLabel, settle, text, router } = await render();
      byLabel<HTMLButtonElement>('Descendre Service 10 dans la liste')?.click();
      await settle();
      expect(router.url).toBe('/extras');
      expect(text('.extra__fr').at(-1)).toBe('Service 10');
    });

    it('brings a page beyond the end back to the last one', async () => {
      const { text } = await render('/extras?page=7');
      expect(text('.extra__fr')).toEqual(['Service 11', 'Service 12']);
    });
  });

  it('puts a service online at once; the box follows the API answer', async () => {
    const { settle, checkboxes, toast, host } = await render();
    const show = vi.spyOn(toast, 'show');
    api.setVisibility.mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR'));
    checkboxes()[1]?.click();
    await settle();
    expect(api.setVisibility).toHaveBeenCalledWith(2, true);
    expect(checkboxes()[1]?.checked).toBe(false);
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('Voiture avec chauffeur :');

    api.setVisibility.mockResolvedValueOnce(testDriver({ isPublished: true }));
    checkboxes()[1]?.click();
    await settle();
    expect(checkboxes()[1]?.checked).toBe(true);
    expect(show).toHaveBeenCalledWith('Voiture avec chauffeur en ligne sur le site');
  });

  it('adds a service, hidden, at the end of the list', async () => {
    const { host, settle, text, dialog, submitDialog, toast } = await render();
    const show = vi.spyOn(toast, 'show');
    host.querySelector<HTMLButtonElement>('ry-page-header .btn')?.click();
    await settle();
    expect(dialog()?.textContent).toContain('Ajouter un service');
    const inputs = [...(dialog()?.querySelectorAll<HTMLInputElement>('input.in') ?? [])];
    const values = ['Blanchisserie', 'Laundry', 'Retour sous 24 h', 'Back within 24 h', '5000'];
    inputs.forEach((input, index) => {
      input.value = values[index] ?? '';
      input.dispatchEvent(new Event('input'));
    });
    const created: AdminExtra = testTransfer({
      id: 4,
      nameFr: 'Blanchisserie',
      isPublished: false,
      price: 5000,
    });
    api.create.mockResolvedValue(created);
    submitDialog();
    await settle();
    expect(api.create).toHaveBeenCalledWith({
      nameFr: 'Blanchisserie',
      nameEn: 'Laundry',
      descriptionFr: 'Retour sous 24 h',
      descriptionEn: 'Back within 24 h',
      billing: 'FLAT',
      onRequest: false,
      price: 5000,
    });
    expect(dialog()).toBeNull();
    expect(text('.extra__fr').at(-1)).toBe('Blanchisserie');
    expect(show).toHaveBeenCalledWith(
      "Service « Blanchisserie » ajouté, masqué : cochez « En ligne » pour l'afficher sur le site",
    );
  });

  it('greys out the add button at the API limit', async () => {
    api.list.mockResolvedValueOnce(
      Array.from({ length: 50 }, (_, index) => testTransfer({ id: index + 1 })),
    );
    const { host } = await render();
    expect(host.querySelector<HTMLButtonElement>('ry-page-header .btn')?.disabled).toBe(true);
  });

  it('edits a service and updates its row', async () => {
    const { byLabel, settle, text, dialog, submitDialog, toast } = await render();
    const show = vi.spyOn(toast, 'show');
    byLabel<HTMLButtonElement>('Modifier Transfert aéroport')?.click();
    await settle();
    expect(dialog()?.textContent).toContain('Modifier le service');
    const price = dialog()?.querySelectorAll<HTMLInputElement>('input.in')[4];
    if (!price) {
      throw new Error('price field missing');
    }
    expect(price.value).toBe('35000');
    price.value = '40000';
    price.dispatchEvent(new Event('input'));
    api.update.mockResolvedValue(testTransfer({ price: 40000 }));
    submitDialog();
    await settle();
    expect(api.update).toHaveBeenCalledWith(1, { price: 40000 });
    expect(text('.extra__price')[0]).toBe(`40 000 FCFA`);
    expect(show).toHaveBeenCalledWith('Service mis à jour');
  });

  it('deletes a service after confirmation', async () => {
    const { byLabel, settle, text, dialog, submitDialog, toast } = await render();
    const show = vi.spyOn(toast, 'show');
    api.remove.mockResolvedValue();
    byLabel<HTMLButtonElement>('Supprimer Massage en chambre')?.click();
    await settle();
    expect(api.remove).not.toHaveBeenCalled();
    expect(dialog()?.textContent).toContain('Supprimer Massage en chambre ?');
    submitDialog();
    await settle();
    expect(api.remove).toHaveBeenCalledWith(3);
    expect(text('.extra__fr')).toEqual(['Transfert aéroport', 'Voiture avec chauffeur']);
    expect(show).toHaveBeenCalledWith('Service « Massage en chambre » supprimé');
  });

  it('offers to hide a service that reservations still use', async () => {
    const { byLabel, settle, dialog, submitDialog, checkboxes } = await render();
    api.remove.mockRejectedValue(new ApiError(409, 'EXTRA_IN_USE'));
    byLabel<HTMLButtonElement>('Supprimer Transfert aéroport')?.click();
    await settle();
    submitDialog();
    await settle();
    expect(dialog()?.textContent).toContain('il ne peut pas être supprimé');
    expect(dialog()?.textContent).toContain('Masquer à la place');

    api.setVisibility.mockResolvedValue(testTransfer({ isPublished: false }));
    submitDialog();
    await settle();
    expect(api.setVisibility).toHaveBeenCalledWith(1, false);
    expect(dialog()).toBeNull();
    expect(checkboxes()[0]?.checked).toBe(false);
  });

  it('says so when the service in use is already hidden', async () => {
    const { byLabel, settle, dialog, submitDialog } = await render();
    api.remove.mockRejectedValue(new ApiError(409, 'EXTRA_IN_USE'));
    byLabel<HTMLButtonElement>('Supprimer Voiture avec chauffeur')?.click();
    await settle();
    submitDialog();
    await settle();
    expect(dialog()?.textContent).toContain('Il est déjà masqué');
    expect(dialog()?.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(
      true,
    );
  });

  it('offers to try again when the list cannot be read', async () => {
    api.list.mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR'));
    const { host, settle, text } = await render();
    expect(host.querySelector('.load-error')?.textContent).toContain(
      "Les services n'ont pas pu être chargés.",
    );
    host.querySelector<HTMLButtonElement>('.load-error button')?.click();
    await settle();
    expect(text('.extra__fr')).toHaveLength(3);
  });
});
