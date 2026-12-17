import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { SessionService } from '../../core/auth/session.service';
import { RuntimeConfigService } from '../../core/config/runtime-config.service';
import { ApiError } from '../../core/http/api-error';
import { BadgesService } from '../../core/navigation/badges.service';
import { ReservationListStateService } from '../../core/reservations/reservation-list-state.service';
import { ReservationsApi } from '../../core/reservations/reservations-api';
import { ToastService } from '../../core/ui/toast.service';
import {
  fakeBadges,
  fakeReservationSession,
  fakeReservationsApi,
  testDetail,
  testList,
  testListItem,
} from '../../testing/reservations-fakes';
import { polyfillDialog } from '../../testing/users-fakes';
import { ReservationsPageComponent } from './reservations-page.component';

@Component({ template: 'Fiche' })
class DetailStubComponent {}

describe('ReservationsPageComponent', () => {
  let api: ReturnType<typeof fakeReservationsApi>;

  beforeAll(() => polyfillDialog());

  beforeEach(() => {
    api = fakeReservationsApi();
    api.list.mockResolvedValue(
      testList(
        [
          testListItem(),
          testListItem({
            id: 2,
            reference: 'RY-0002',
            status: 'PENDING',
            source: 'PHONE',
            sourceLabel: 'Téléphone',
            guest: { id: 5, firstName: null, lastName: 'Ba', email: null, phone: null },
            amount: null,
            accommodation: { id: 2, slug: 'studio', nameFr: 'Studio', photo: null },
          }),
          testListItem({ id: 3, reference: 'RY-0003', status: 'CONFIRMED' }),
          testListItem({ id: 4, reference: 'RY-0004', status: 'EXPIRED' }),
        ],
        {
          counts: { ALL: 4, PENDING: 2, CONFIRMED: 1, DECLINED: 0, CANCELLED: 0, EXPIRED: 1 },
        },
      ),
    );
  });

  async function render(url = '/reservations', permissions = ['reservations.manage']) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'reservations', component: ReservationsPageComponent },
          { path: 'reservations/:reference', component: DetailStubComponent },
        ]),
        { provide: ReservationsApi, useValue: api },
        { provide: SessionService, useValue: fakeReservationSession(permissions) },
        { provide: BadgesService, useValue: fakeBadges() },
        {
          provide: RuntimeConfigService,
          useValue: {
            config: { apiUrl: 'https://api.example.com/api', siteUrl: 'https://www.example.com' },
          },
        },
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url);
    await harness.fixture.whenStable();
    const host = harness.routeNativeElement as HTMLElement;
    const router = TestBed.inject(Router);
    const settle = async () => {
      await harness.fixture.whenStable();
      await harness.fixture.whenStable();
    };
    return { harness, host, router, settle };
  }

  it('lists the reservations like the template', async () => {
    const { host } = await render();
    expect(api.list).toHaveBeenCalledWith(expect.objectContaining({ page: 1, perPage: 10 }));
    const rows = [...host.querySelectorAll<HTMLAnchorElement>('a.booking')];
    expect(rows.map((row) => row.getAttribute('href'))).toEqual([
      '/reservations/RY-0001',
      '/reservations/RY-0002',
      '/reservations/RY-0003',
      '/reservations/RY-0004',
    ]);
    expect(rows[0]?.textContent).toContain('Aminata Diop');
    expect(rows[0]?.textContent).toContain('reçue le 8 déc.');
    expect(rows[0]?.querySelector('.badge')?.className).toBe('badge badge--pending');
    expect(rows[0]?.querySelector('.badge')?.textContent).toBe('Nouvelle');
    expect(rows[1]?.textContent).toContain('saisie le 8 déc.');
    expect(rows[1]?.textContent).toContain('Non renseigné');
    expect(rows[1]?.querySelector('.badge')?.textContent).toBe('En attente');
    const tabs = [...host.querySelectorAll('[role="tab"]')].map((tab) =>
      tab.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(rows[3]?.querySelector('.badge')?.className).toBe('badge badge--expired');
    expect(rows[3]?.querySelector('.badge')?.textContent).toBe('Expirée');
    expect(tabs).toEqual([
      'Toutes 4',
      'À traiter 2',
      'Confirmées 1',
      'Refusées 0',
      'Annulées 0',
      'Expirées 1',
    ]);
    expect(TestBed.inject(ReservationListStateService).last()?.references).toEqual([
      'RY-0001',
      'RY-0002',
      'RY-0003',
      'RY-0004',
    ]);
  });

  it('shows the photo of the accommodation in the row, and nothing without one', async () => {
    const { host } = await render();
    const rows = [...host.querySelectorAll<HTMLAnchorElement>('a.booking')];
    const img = rows[0]?.querySelector<HTMLImageElement>('img.booking__img');
    expect(img?.getAttribute('src')).toBe(
      'https://www.example.com/assets/rooms/chambre-jardin.webp',
    );
    expect(img?.getAttribute('alt')).toBe('Chambre Jardin, lit double');
    expect(rows[0]?.classList).toContain('booking--photo');
    expect(rows[1]?.querySelector('img')).toBeNull();
    expect(rows[1]?.classList).not.toContain('booking--photo');
  });

  it('shows grey rows in place of the list while it loads, then the list', async () => {
    let answer: (list: ReturnType<typeof testList>) => void = () => undefined;
    api.list.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const { host, settle } = await render();
    const skeleton = host.querySelector('.bookings .skeleton');
    expect(skeleton?.getAttribute('aria-hidden')).toBe('true');
    expect(skeleton?.querySelectorAll('.row.booking')).toHaveLength(10);
    expect(host.querySelector('.bookings .sr-only')?.textContent).toBe(
      'Chargement des réservations…',
    );
    expect(host.querySelector('a.booking')).toBeNull();
    answer(testList([testListItem()]));
    await settle();
    expect(host.querySelector('.bookings .skeleton')).toBeNull();
    expect(host.querySelectorAll('a.booking')).toHaveLength(1);
    // Trait glissant sous l'onglet actif.
    expect(host.querySelector('[role="tablist"]')?.classList).toContain('tab-ink');
  });

  it('reads the filters of the address and keeps them there', async () => {
    const { host, router, settle } = await render(
      '/reservations?status=PENDING&accommodation=2&q=diop&page=2',
    );
    expect(api.list).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: 'PENDING', accommodationId: 2, q: 'diop', page: 2 }),
    );
    expect(host.querySelector<HTMLInputElement>('#filter-q')?.value).toBe('diop');
    expect(host.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toContain(
      'À traiter',
    );
    host.querySelectorAll<HTMLButtonElement>('[role="tab"]')[2]?.click();
    await settle();
    expect(router.url).toBe('/reservations?status=CONFIRMED&accommodation=2&q=diop');
    host.querySelectorAll<HTMLButtonElement>('[role="tab"]')[5]?.click();
    await settle();
    expect(router.url).toBe('/reservations?status=EXPIRED&accommodation=2&q=diop');
    expect(api.list).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'EXPIRED' }));
    host.querySelectorAll<HTMLButtonElement>('[role="tab"]')[2]?.click();
    await settle();
    const source = host.querySelector<HTMLSelectElement>('#filter-source')!;
    source.value = 'PHONE';
    source.dispatchEvent(new Event('change'));
    await settle();
    expect(router.url).toContain('source=PHONE');
    expect(api.list).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: 'CONFIRMED', source: 'PHONE', page: 1 }),
    );
  });

  it('folds the filters under the tabs, and shows the active ones as removable chips', async () => {
    const { host, router, settle } = await render(
      '/reservations?status=PENDING&source=PHONE&accommodation=2&q=diop',
    );
    const toggle = host.querySelector<HTMLButtonElement>('.filters-toggle')!;
    const panel = host.querySelector<HTMLElement>('#reservation-filters')!;
    // Fermé par défaut ; le bouton compte les filtres du panneau (pas la recherche).
    expect(panel.hidden).toBe(true);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.textContent?.trim()).toBe('Filtres (2)');
    toggle.click();
    await settle();
    expect(panel.hidden).toBe(false);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');

    const chips = () =>
      [...host.querySelectorAll<HTMLButtonElement>('button.chip')].map((chip) =>
        chip.textContent?.trim(),
      );
    expect(chips()).toEqual([
      'Recherche : « diop »',
      'Provenance : Téléphone',
      'Hébergement : Suite Terrasse',
    ]);
    host.querySelector<HTMLButtonElement>('button.chip[data-filter="source"]')?.click();
    await settle();
    expect(router.url).toBe('/reservations?status=PENDING&accommodation=2&q=diop');
    expect(toggle.textContent?.trim()).toBe('Filtres (1)');

    // « Effacer les filtres » garde l'onglet de statut.
    host.querySelector<HTMLButtonElement>('.chips__clear')?.click();
    await settle();
    expect(router.url).toBe('/reservations?status=PENDING');
    expect(host.querySelector('.chips')).toBeNull();
    expect(toggle.textContent?.trim()).toBe('Filtres');
  });

  it('opens the panel by itself on a wrong period', async () => {
    const { host } = await render('/reservations?from=2026-12-10&to=2026-12-01');
    expect(host.querySelector<HTMLElement>('#reservation-filters')?.hidden).toBe(false);
  });

  it('searches 400 ms after the last letter, at once with Enter', async () => {
    const { host, router, settle } = await render();
    const input = host.querySelector<HTMLInputElement>('#filter-q')!;
    input.value = 'Di';
    input.dispatchEvent(new Event('input'));
    input.value = 'Diop';
    input.dispatchEvent(new Event('input'));
    expect(router.url).toBe('/reservations');
    await vi.waitFor(() => expect(router.url).toBe('/reservations?q=Diop'));
    input.value = 'RY-0002';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await settle();
    expect(router.url).toBe('/reservations?q=RY-0002');
  });

  it('does not ask the list for a period that ends before it starts', async () => {
    const { host } = await render('/reservations?from=2026-12-10&to=2026-12-01');
    expect(api.list).not.toHaveBeenCalled();
    expect(host.querySelector('#filter-period-error')?.textContent).toContain('date de fin');
  });

  it('pages the list', async () => {
    api.list.mockResolvedValue(testList([testListItem()], { total: 73, page: 2 }));
    const { host, router, settle } = await render('/reservations?page=2');
    expect(host.querySelector('.pager__range')?.textContent).toBe('11–20 sur 73 réservations');
    expect(host.querySelector('[aria-current="page"]')?.textContent?.trim()).toBe('2');
    window.scrollTo = vi.fn();
    host.querySelector<HTMLButtonElement>('[aria-label="Page suivante"]')?.click();
    await settle();
    expect(router.url).toBe('/reservations?page=3');
  });

  it('explains an empty list and a failure', async () => {
    api.list.mockResolvedValueOnce(testList([]));
    const empty = await render('/reservations?q=personne');
    expect(empty.host.textContent).toContain('Aucune réservation ne correspond à ces filtres.');
    TestBed.resetTestingModule();
    api.list.mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR'));
    const failed = await render();
    expect(failed.host.querySelector('[role="alert"]')).not.toBeNull();
    expect(failed.host.textContent).toContain('Réessayer');
  });

  it('only offers the new reservation with reservations.manage', async () => {
    const reader = await render('/reservations', ['reservations.view']);
    expect(reader.host.querySelector('.list-tools__new')).toBeNull();
    TestBed.resetTestingModule();
    const manager = await render();
    expect(manager.host.querySelector('.list-tools__new')?.textContent).toContain(
      'Nouvelle réservation',
    );
  });

  it('opens the new reservation after saving it', async () => {
    const { host, router, settle } = await render('/reservations', [
      'reservations.manage',
      'availability.edit',
    ]);
    const toast = vi.spyOn(TestBed.inject(ToastService), 'show');
    host.querySelector<HTMLButtonElement>('.list-tools__new')?.click();
    await settle();
    // « Nouvelle réservation » seule : plus d'onglet « Indisponibilité ».
    expect(host.querySelectorAll('ry-reservation-form-dialog [role="tab"]')).toHaveLength(0);
    expect(host.querySelector('ry-reservation-form-dialog h2')?.textContent).toBe(
      'Nouvelle réservation',
    );
    const select = host.querySelector<HTMLSelectElement>('#form-accommodationId')!;
    select.value = select.options[1]!.value;
    select.dispatchEvent(new Event('change'));
    const lastName = host.querySelector<HTMLInputElement>('#form-lastName')!;
    lastName.value = 'Diop';
    lastName.dispatchEvent(new Event('input'));
    api.create.mockResolvedValue(testDetail({ reference: 'RY-0042', source: 'BOOKING' }));
    host
      .querySelector<HTMLButtonElement>('ry-reservation-form-dialog button[type="submit"]')
      ?.click();
    await vi.waitFor(() => expect(router.url).toBe('/reservations/RY-0042'));
    expect(toast).toHaveBeenCalledWith('Réservation RY-0042 enregistrée');
  });
});
