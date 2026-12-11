import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AccommodationsApi } from '../../core/accommodations/accommodations-api';
import { SessionService } from '../../core/auth/session.service';
import { RuntimeConfigService } from '../../core/config/runtime-config.service';
import { ApiError } from '../../core/http/api-error';
import { ToastService } from '../../core/ui/toast.service';
import { fakeAccommodationsApi, testRoom, testStudio } from '../../testing/accommodations-fakes';
import { fakeReservationSession } from '../../testing/reservations-fakes';
import { polyfillDialog } from '../../testing/users-fakes';
import { AccommodationsPageComponent } from './accommodations-page.component';

const ALL = ['accommodations.content', 'accommodations.pricing', 'accommodations.visibility'];

describe('AccommodationsPageComponent', () => {
  let api: ReturnType<typeof fakeAccommodationsApi>;

  beforeAll(() => polyfillDialog());

  beforeEach(() => {
    api = fakeAccommodationsApi();
  });

  async function render(permissions: readonly string[] = ALL) {
    TestBed.configureTestingModule({
      imports: [AccommodationsPageComponent],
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
    const fixture = TestBed.createComponent(AccommodationsPageComponent);
    document.body.appendChild(fixture.nativeElement);
    const settle = async () => {
      for (let i = 0; i < 3; i++) {
        await fixture.whenStable();
      }
    };
    await settle();
    const host = fixture.nativeElement as HTMLElement;
    const text = (selector: string) =>
      [...host.querySelectorAll(selector)].map((element) =>
        element.textContent?.replace(/\s+/g, ' ').trim(),
      );
    const byLabel = <T extends HTMLElement>(label: string) =>
      host.querySelector<T>(`[aria-label="${label}"]`);
    const checkboxes = () => [...host.querySelectorAll<HTMLInputElement>('.room input')];
    return {
      fixture,
      host,
      settle,
      text,
      byLabel,
      checkboxes,
      toast: TestBed.inject(ToastService),
    };
  }

  it('shows one card per accommodation, like the template', async () => {
    const { host, text } = await render();
    expect(text('.room__name')).toEqual(['Chambre Jardin', 'Studio Baobab']);
    expect(text('.room__cat')).toEqual(['Chambres & Suites', 'Appartements']);
    expect(text('.room__summary')).toEqual([
      '20 m² · 2 adultes, 1 enfant · 4 chambres',
      '58 m² · 2 chambres',
    ]);
    // Les prix viennent de l'API.
    expect(text('.room__price')).toEqual(['dès 132 500 FCFA / nuit', 'dès 540 000 FCFA / sem.']);
    expect(host.querySelector<HTMLImageElement>('.room__img')?.src).toBe(
      'https://www.example.com/assets/test/photo-10.webp',
    );
    expect(text('.room__online')).toEqual(['En ligne', 'Masqué']);
    expect(host.querySelectorAll('.room.is-hidden')).toHaveLength(1);
    expect(host.querySelector('.room__edit')?.getAttribute('href')).toBe('/accommodations/1');
  });

  it('moves a card at once and saves the new order', async () => {
    const { byLabel, settle, text, toast } = await render();
    api.reorder.mockResolvedValue([testStudio(), testRoom()]);
    const show = vi.spyOn(toast, 'show');
    expect(byLabel<HTMLButtonElement>('Avancer Chambre Jardin dans la liste')?.disabled).toBe(true);
    byLabel<HTMLButtonElement>('Reculer Chambre Jardin dans la liste')?.click();
    await settle();
    expect(api.reorder).toHaveBeenCalledWith([2, 1]);
    expect(text('.room__name')).toEqual(['Studio Baobab', 'Chambre Jardin']);
    expect(show).toHaveBeenCalledWith('Chambre Jardin déplacé en position 2');
  });

  it('puts the order back when the API refuses it', async () => {
    const { byLabel, settle, text, host } = await render();
    api.reorder.mockRejectedValue(new ApiError(400, 'INVALID_ORDER'));
    byLabel<HTMLButtonElement>('Reculer Chambre Jardin dans la liste')?.click();
    await settle();
    expect(text('.room__name')).toEqual(['Chambre Jardin', 'Studio Baobab']);
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(
      "L'ordre envoyé doit contenir chaque élément une seule fois.",
    );
  });

  it('asks before hiding an accommodation from the whole site', async () => {
    const { host, settle, checkboxes, toast } = await render();
    api.setVisibility.mockResolvedValue(testRoom({ isPublished: false }));
    const show = vi.spyOn(toast, 'show');
    checkboxes()[0]?.click();
    await settle();
    // Rien n'est envoyé avant la confirmation ; la case reste cochée.
    expect(api.setVisibility).not.toHaveBeenCalled();
    expect(checkboxes()[0]?.checked).toBe(true);
    const dialog = host.querySelector('dialog[open]');
    expect(dialog?.textContent).toContain('Masquer Chambre Jardin ?');
    expect(dialog?.textContent).toContain('Il disparaît partout sur le site');
    dialog?.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
    await settle();
    expect(api.setVisibility).toHaveBeenCalledWith(1, false);
    expect(show).toHaveBeenCalledWith('Chambre Jardin masqué du site');
    expect(host.querySelector('dialog[open]')).toBeNull();
    expect(checkboxes()[0]?.checked).toBe(false);
  });

  it('puts an accommodation back online at once, or says why it cannot', async () => {
    const { host, settle, checkboxes, toast } = await render();
    const show = vi.spyOn(toast, 'show');
    api.setVisibility.mockRejectedValueOnce(new ApiError(409, 'ACCOMMODATION_INCOMPLETE'));
    checkboxes()[1]?.click();
    await settle();
    expect(api.setVisibility).toHaveBeenCalledWith(2, true);
    expect(checkboxes()[1]?.checked).toBe(false);
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(
      'Studio Baobab : Cet hébergement est incomplet',
    );

    api.setVisibility.mockResolvedValueOnce(testStudio({ isPublished: true }));
    checkboxes()[1]?.click();
    await settle();
    expect(checkboxes()[1]?.checked).toBe(true);
    expect(show).toHaveBeenCalledWith('Studio Baobab de nouveau en ligne');
  });

  it('shows only the actions allowed by the permissions', async () => {
    const { host, checkboxes, text } = await render(['accommodations.pricing']);
    expect(host.querySelector('.room__arrow')).toBeNull();
    expect(checkboxes()).toHaveLength(0);
    expect(text('.room__online')).toEqual(['En ligne', 'Masqué']);
    expect(text('.room__edit')).toEqual(['Modifier', 'Modifier']);
  });

  it('offers to try again when the list cannot be read', async () => {
    api.list.mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR'));
    const { host, settle, text } = await render();
    expect(host.querySelector('.load-error')?.textContent).toContain(
      "Les hébergements n'ont pas pu être chargés.",
    );
    host.querySelector<HTMLButtonElement>('.load-error button')?.click();
    await settle();
    expect(text('.room__name')).toHaveLength(2);
  });
});
