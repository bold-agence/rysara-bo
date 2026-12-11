import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AccommodationsApi } from '../../core/accommodations/accommodations-api';
import { SessionService } from '../../core/auth/session.service';
import { RuntimeConfigService } from '../../core/config/runtime-config.service';
import { ApiError } from '../../core/http/api-error';
import { ToastService } from '../../core/ui/toast.service';
import { fakeAccommodationsApi, testPhoto, testRoom } from '../../testing/accommodations-fakes';
import { fakeReservationSession } from '../../testing/reservations-fakes';
import { polyfillDialog } from '../../testing/users-fakes';
import { AccommodationDetailPageComponent } from './accommodation-detail-page.component';

const ALL = ['accommodations.content', 'accommodations.pricing', 'accommodations.visibility'];

describe('AccommodationDetailPageComponent', () => {
  let api: ReturnType<typeof fakeAccommodationsApi>;

  beforeAll(() => polyfillDialog());

  beforeEach(() => {
    api = fakeAccommodationsApi();
  });

  async function render(id = '1', permissions: readonly string[] = ALL) {
    TestBed.configureTestingModule({
      imports: [AccommodationDetailPageComponent],
      providers: [
        provideRouter([]),
        { provide: AccommodationsApi, useValue: api },
        { provide: SessionService, useValue: fakeReservationSession(permissions) },
        {
          provide: RuntimeConfigService,
          useValue: {
            config: { apiUrl: 'https://api.example.com/api', siteUrl: 'https://www.example.com' },
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(AccommodationDetailPageComponent);
    fixture.componentRef.setInput('id', id);
    document.body.appendChild(fixture.nativeElement);
    const settle = async () => {
      for (let i = 0; i < 3; i++) {
        await fixture.whenStable();
      }
    };
    await settle();
    const host = fixture.nativeElement as HTMLElement;
    const clean = (value: string | null | undefined) => value?.replace(/\s+/g, ' ').trim();
    const field = <T extends HTMLElement = HTMLInputElement>(label: string) => {
      const found = [...host.querySelectorAll('.field')].find(
        (node) => clean(node.querySelector('.lbl')?.textContent) === label,
      );
      return found?.querySelector<T>('input, textarea, select') ?? null;
    };
    const type = async (control: HTMLInputElement | HTMLTextAreaElement | null, value: string) => {
      if (!control) {
        throw new Error('Field not found');
      }
      control.value = value;
      control.dispatchEvent(new Event('input'));
      await settle();
    };
    const choose = async (control: HTMLSelectElement | null, value: string) => {
      if (!control) {
        throw new Error('Select not found');
      }
      control.value = value;
      control.dispatchEvent(new Event('change'));
      await settle();
    };
    const button = (name: string) =>
      [...host.querySelectorAll<HTMLButtonElement>('button')].find(
        (node) => clean(node.textContent) === name,
      );
    const byLabel = (label: string) =>
      host.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`);
    const status = () => clean(host.querySelector('.save-bar__status')?.textContent);
    return {
      fixture,
      host,
      settle,
      field,
      type,
      choose,
      button,
      byLabel,
      status,
      clean,
      toast: TestBed.inject(ToastService),
    };
  }

  it('shows the sheet of a room like the template', async () => {
    const { host, field, clean, status, button } = await render();
    expect(api.get).toHaveBeenCalledWith(1);
    expect(clean(host.querySelector('h1')?.textContent)).toBe('Chambre Jardin');
    expect(clean(host.querySelector('ry-page-header .lbl')?.textContent)).toBe(
      'Modifier · Chambres & Suites',
    );
    const link = [...host.querySelectorAll('a')].find((a) =>
      a.textContent?.includes('Voir la fiche'),
    );
    expect(link?.getAttribute('href')).toBe('https://www.example.com/accommodation/chambre-jardin');
    expect(field('Nom affiché')?.value).toBe('Chambre Jardin');
    expect(field<HTMLTextAreaElement>('Description')?.value).toBe('Description de la chambre.');
    expect(field('Prix par nuit (FCFA)')?.value).toBe('132500');
    expect(field<HTMLSelectElement>('Nombre de chambres')?.value).toBe('4');
    expect(field<HTMLSelectElement>('Enfants max.')?.value).toBe('1');
    expect(clean(host.querySelector('.photos__count')?.textContent)).toBe('· 3');
    expect(host.querySelector<HTMLImageElement>('.ph--main img')?.src).toBe(
      'https://www.example.com/assets/test/photo-10.webp',
    );
    // Les équipements et leur icône (code de l'API, sinon icône générique).
    expect([...host.querySelectorAll('.eq__row')].map((row) => clean(row.textContent))).toEqual([
      'Équipement 1',
      'Équipement 2',
    ]);
    expect(host.querySelectorAll('.eq__row .eq__svg circle')).toHaveLength(1);
    expect(status()).toBe('Aucune modification');
    expect(button('Enregistrer')?.disabled).toBe(true);
  });

  it('switches the texts to English', async () => {
    const { field, button, host, settle } = await render();
    button('English')?.click();
    await settle();
    expect(field('Name (English)')?.value).toBe('Garden Room');
    expect(field('View (English)')?.value).toBe('Garden view');
    expect([...host.querySelectorAll('.eq__row')].map((row) => row.textContent?.trim())).toEqual([
      'Amenity 1',
      'Amenity 2',
    ]);
  });

  it('shows the packages of a hidden studio, without the link to the site', async () => {
    const { host, field, clean } = await render('2');
    expect(api.get).toHaveBeenCalledWith(2);
    expect(clean(host.querySelector('.badge')?.textContent)).toBe('Masqué');
    expect(
      [...host.querySelectorAll('a')].some((a) => a.textContent?.includes('Voir la fiche')),
    ).toBe(false);
    expect(field('Prix par nuit (FCFA)')).toBeNull();
    const packages = [...host.querySelectorAll('.package__line')].map((line) => [
      clean(line.querySelector('.package__label')?.textContent),
      line.querySelector('input')?.value,
    ]);
    expect(packages).toEqual([
      ['1 semaine', '540000'],
      ['2 semaines', '1000000'],
      ['3 semaines', '1410000'],
      ['1 mois', '1600000'],
    ]);
    expect(host.textContent).toContain('7 nuits');
    expect(host.textContent).toContain('1 (un studio se loue entier)');
  });

  it('saves the changed parts with a single button, then shows the saved state', async () => {
    const { field, type, choose, button, status, toast, settle } = await render();
    const show = vi.spyOn(toast, 'show');
    api.updateContent.mockResolvedValue(testRoom({ introFr: 'Une chambre au calme.' }));
    api.updatePricing.mockResolvedValue(testRoom({ introFr: 'Une chambre au calme.', stock: 3 }));

    await type(
      field<HTMLTextAreaElement>('Introduction (en haut de la fiche)'),
      'Une chambre au calme.',
    );
    await choose(field<HTMLSelectElement>('Nombre de chambres'), '3');
    expect(status()).toBe('Modifications non enregistrées');
    button('Enregistrer')?.click();
    await settle();

    expect(api.updateContent).toHaveBeenCalledWith(1, { introFr: 'Une chambre au calme.' });
    expect(api.updatePricing).toHaveBeenCalledWith(1, { stock: 3 });
    expect(api.updateAmenities).not.toHaveBeenCalled();
    expect(show).toHaveBeenCalledWith('Modifications enregistrées');
    expect(status()).toBe('Aucune modification');
  });

  it('cancels every unsaved change, photos included', async () => {
    const { field, type, byLabel, button, status, host, settle } = await render();
    await type(field('Nom affiché'), 'Autre nom');
    byLabel('Retirer la photo 3')?.click();
    await settle();
    expect(host.querySelectorAll('figure.ph')).toHaveLength(2);
    button('Annuler')?.click();
    await settle();
    expect(field('Nom affiché')?.value).toBe('Chambre Jardin');
    expect(host.querySelectorAll('figure.ph')).toHaveLength(3);
    expect(status()).toBe('Aucune modification');
  });

  it('checks the fields before sending, and opens the tab with the error', async () => {
    const { field, type, button, host, settle, status } = await render();
    button('English')?.click();
    await settle();
    await type(field('Name (English)'), ' ');
    button('Français')?.click();
    await settle();
    await type(field('Prix par nuit (FCFA)'), '0');
    button('Enregistrer')?.click();
    await settle();
    expect(api.updateContent).not.toHaveBeenCalled();
    expect(api.updatePricing).not.toHaveBeenCalled();
    // Le prix est sur les deux onglets : l'onglet reste « Français », avec une pastille sur English.
    expect(field('Prix par nuit (FCFA)')?.parentElement?.textContent).toContain(
      'Valeur trop petite.',
    );
    expect(host.querySelector('#tab-en .texts__dot')).not.toBeNull();
    expect(status()).toBe('Corrigez les champs signalés.');

    await type(field('Prix par nuit (FCFA)'), '132500');
    button('Enregistrer')?.click();
    await settle();
    // Plus d'erreur en français : l'onglet English s'ouvre sur le champ à corriger.
    expect(host.querySelector('#tab-en')?.getAttribute('aria-selected')).toBe('true');
    expect(field('Name (English)')?.parentElement?.textContent).toContain(
      'Ce champ est obligatoire.',
    );
  });

  it('keeps only the refused part unsaved, with the reason', async () => {
    const { field, type, choose, button, status, host, settle } = await render();
    api.updateContent.mockResolvedValue(testRoom({ viewFr: 'Vue sur la mer' }));
    api.updatePricing.mockRejectedValue(
      new ApiError(409, 'BELOW_CONFIRMED_RESERVATIONS', {}, [
        { night: '2026-12-20', requested: 1, confirmed: 3 },
      ]),
    );
    await type(field('Vue'), 'Vue sur la mer');
    await choose(field<HTMLSelectElement>('Nombre de chambres'), '1');
    button('Enregistrer')?.click();
    await settle();
    await settle();

    expect(host.querySelector('.side [role="alert"]')?.textContent).toContain(
      'des réservations confirmées occupent déjà 3 chambres le dim. 20 déc. 2026',
    );
    expect(status()).toBe('Enregistré, sauf : tarifs.');
    expect(field('Vue')?.value).toBe('Vue sur la mer');
    expect(field<HTMLSelectElement>('Nombre de chambres')?.value).toBe('1');
    expect(button('Enregistrer')?.disabled).toBe(false);

    // Seule la partie refusée repart au prochain essai.
    api.updatePricing.mockResolvedValue(testRoom({ viewFr: 'Vue sur la mer', stock: 1 }));
    button('Enregistrer')?.click();
    await settle();
    expect(api.updateContent).toHaveBeenCalledTimes(1);
    expect(api.updatePricing).toHaveBeenCalledTimes(2);
  });

  it('shows the field errors returned by the API under the field', async () => {
    const { field, type, button, settle } = await render();
    api.updateContent.mockRejectedValue(
      new ApiError(400, 'VALIDATION_FAILED', { descriptionFr: 'TOO_LONG' }),
    );
    await type(field<HTMLTextAreaElement>('Description'), 'Texte');
    button('Enregistrer')?.click();
    await settle();
    expect(field('Description')?.parentElement?.textContent).toContain('Ce texte est trop long.');
  });

  it('changes the photos in the draft, and sends them on save', async () => {
    const { byLabel, button, host, settle } = await render();
    const saved = testRoom({ photos: [testPhoto(12, { isCover: true }), testPhoto(11)] });
    api.removePhoto.mockResolvedValue(testRoom({ photos: [testPhoto(11), testPhoto(12)] }));
    api.updatePhoto.mockResolvedValue(saved);
    api.reorderPhotos.mockResolvedValue(saved);

    byLabel('Mettre la photo 3 en photo principale')?.click();
    await settle();
    expect(host.querySelector<HTMLImageElement>('.ph--main img')?.src).toContain('photo-12');
    byLabel('Retirer la photo 2')?.click();
    await settle();
    expect(host.querySelectorAll('figure.ph')).toHaveLength(2);
    expect(api.removePhoto).not.toHaveBeenCalled();

    button('Enregistrer')?.click();
    await settle();
    expect(api.removePhoto).toHaveBeenCalledWith(1, 10);
    expect(api.updatePhoto).toHaveBeenCalledWith(1, 12, { isCover: true });
    expect(api.reorderPhotos).toHaveBeenCalledWith(1, [12, 11]);
  });

  it('adds an amenity with both labels and picks its icon', async () => {
    const { host, button, byLabel, settle, type, field } = await render();
    api.updateAmenities.mockImplementation((_id, amenities) =>
      Promise.resolve(
        testRoom({
          amenities: amenities.map((amenity, index) => ({
            ...amenity,
            id: index + 1,
            displayOrder: index + 1,
          })),
        }),
      ),
    );
    await type(field('Nouvel équipement (français)'), 'Coffre-fort');
    button('Ajouter')?.click();
    await settle();
    expect(field('New amenity (English)')?.parentElement?.textContent).toContain(
      'Ce champ est obligatoire.',
    );
    await type(field('New amenity (English)'), 'Safe');
    button('Ajouter')?.click();
    await settle();
    expect(host.querySelectorAll('.eq__row')).toHaveLength(3);

    byLabel("Choisir l'icône de « Coffre-fort »")?.click();
    await settle();
    // L'icône refusée (balise script) n'est pas proposée.
    expect(
      [...host.querySelectorAll('.eq-choice')].map((choice) => choice.textContent?.trim()),
    ).toEqual(['Étoile', 'Wi-Fi']);
    button('Étoile')?.click();
    await settle();
    byLabel('Retirer : Équipement 2')?.click();
    await settle();

    button('Enregistrer')?.click();
    await settle();
    expect(api.updateAmenities).toHaveBeenCalledWith(1, [
      { labelFr: 'Équipement 1', labelEn: 'Amenity 1', icon: 'wifi' },
      { labelFr: 'Coffre-fort', labelEn: 'Safe', icon: 'star' },
    ]);
  });

  it('follows the permissions of each part', async () => {
    const { field, host } = await render('1', ['accommodations.pricing']);
    expect(field('Nom affiché')?.disabled).toBe(true);
    expect(field('Surface (m²)')?.disabled).toBe(true);
    expect(field('Prix par nuit (FCFA)')?.disabled).toBe(false);
    expect(host.querySelector('.ph__bar')).toBeNull();
    expect(host.querySelector('.eq-add')).toBeNull();
    expect(host.querySelector('.save-bar')).not.toBeNull();
  });

  it('is read-only with the visibility permission only', async () => {
    const { field, host } = await render('1', ['accommodations.visibility']);
    expect(field('Nom affiché')?.disabled).toBe(true);
    expect(field('Prix par nuit (FCFA)')?.disabled).toBe(true);
    expect(host.querySelector('.save-bar')).toBeNull();
    expect(host.textContent).toContain('Lecture seule');
  });

  it('asks before leaving with unsaved changes', async () => {
    const { fixture, field, type, host, settle } = await render();
    const page = fixture.componentInstance;
    expect(page.canLeave()).toBe(true);
    await type(field('Nom affiché'), 'Autre nom');

    const stay = page.canLeave() as Promise<boolean>;
    await settle();
    const dialog = host.querySelector('dialog[open]');
    expect(dialog?.textContent).toContain('Quitter sans enregistrer ?');
    dialog?.querySelector<HTMLButtonElement>('.panel__foot .btn-o')?.click();
    expect(await stay).toBe(false);

    const leave = page.canLeave() as Promise<boolean>;
    await settle();
    host.querySelector<HTMLButtonElement>('dialog[open] button[type="submit"]')?.click();
    expect(await leave).toBe(true);
  });

  it('says when the accommodation does not exist', async () => {
    api.get.mockRejectedValue(new ApiError(404, 'ACCOMMODATION_NOT_FOUND'));
    const { host, clean } = await render('99');
    expect(clean(host.querySelector('h1')?.textContent)).toBe('Hébergement introuvable');
  });
});
