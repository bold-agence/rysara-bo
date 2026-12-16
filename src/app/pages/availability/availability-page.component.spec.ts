import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { SessionService } from '../../core/auth/session.service';
import { AvailabilityApi } from '../../core/availability/availability-api';
import { ApiError } from '../../core/http/api-error';
import { BadgesService } from '../../core/navigation/badges.service';
import { ReservationsApi } from '../../core/reservations/reservations-api';
import { ToastService } from '../../core/ui/toast.service';
import {
  TEST_TODAY,
  fakeAvailabilityApi,
  testBatch,
  testGrid,
} from '../../testing/availability-fakes';
import {
  fakeBadges,
  fakeReservationSession,
  fakeReservationsApi,
} from '../../testing/reservations-fakes';
import { polyfillDialog } from '../../testing/users-fakes';
import { AvailabilityPageComponent } from './availability-page.component';

@Component({ template: 'Fiche' })
class DetailStubComponent {}

const EDITOR = ['availability.edit', 'reservations.manage'];

describe('AvailabilityPageComponent', () => {
  let api: ReturnType<typeof fakeAvailabilityApi>;

  beforeAll(() => polyfillDialog());

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(`${TEST_TODAY}T10:00:00Z`));
    api = fakeAvailabilityApi();
  });

  afterEach(() => vi.useRealTimers());

  async function render(url = '/availability', permissions: readonly string[] = EDITOR) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'availability', component: AvailabilityPageComponent },
          { path: 'reservations/:reference', component: DetailStubComponent },
        ]),
        { provide: AvailabilityApi, useValue: api },
        { provide: ReservationsApi, useValue: fakeReservationsApi() },
        { provide: SessionService, useValue: fakeReservationSession(permissions) },
        { provide: BadgesService, useValue: fakeBadges() },
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url);
    const settle = async () => {
      for (let i = 0; i < 4; i++) {
        await harness.fixture.whenStable();
      }
    };
    await settle();
    const host = harness.routeNativeElement as HTMLElement;
    const text = (selector: string) =>
      [...host.querySelectorAll(selector)].map((element) =>
        element.textContent?.replace(/\s+/g, ' ').trim(),
      );
    const toast = TestBed.inject(ToastService);
    return { harness, host, settle, text, toast, router: TestBed.inject(Router) };
  }

  it('shows 30 nights per online accommodation, from today', async () => {
    const { host, text } = await render();
    expect(api.grid).toHaveBeenCalledWith('2026-12-11', '2027-01-10');
    expect(api.grid).toHaveBeenCalledWith('2026-12-01', '2027-01-01');
    expect(host.querySelector('.bk-range')?.textContent?.trim()).toBe(
      '11 déc. 2026 – 9 janv. 2027',
    );
    expect(host.querySelectorAll('.bk-days .bk-d')).toHaveLength(30);
    expect(text('.bk-tt__name')).toEqual(['Chambre Jardin4 chambres', 'Studio BaobabAppartement']);
    // Le studio n'a pas de prix par nuit : pas de ligne de prix (aucun montant inventé).
    expect(text('.bk-row--price .bk-lab')).toEqual(['Prix · nuit']);
    expect(host.querySelector('.bk-today')?.classList).toContain('is-hidden');
    expect(text('#month-title')).toEqual(['Ce mois-ci · décembre 2026']);
    expect(host.textContent).toContain('Rien ce mois-ci.');
  });

  it('moves by 30 nights through the address', async () => {
    const { host, settle, router } = await render();
    host.querySelector<HTMLButtonElement>('[aria-label="30 nuits suivantes"]')?.click();
    await settle();
    expect(router.url).toBe('/availability?from=2027-01-10');
    expect(api.grid).toHaveBeenCalledWith('2027-01-10', '2027-02-09');
    expect(api.grid).toHaveBeenCalledWith('2027-01-01', '2027-02-01');
    expect(host.querySelector('.bk-today')?.classList).not.toContain('is-hidden');
  });

  it('sells one room elsewhere in one click and shows the new count', async () => {
    const { host, settle, toast } = await render();
    api.change.mockResolvedValue({
      batchIds: ['b1'],
      accommodations: testGrid({
        count: 1,
        cell: () => ({ freeRooms: 3, soldElsewhere: 1 }),
      }).accommodations.slice(0, 1),
    });
    const number = host.querySelector<HTMLButtonElement>('.bk-nb');
    expect(number?.getAttribute('aria-label')).toBe(
      'Chambre Jardin · nuit du ven. 11 déc. 2026 · 4 à vendre sur 4 · cliquer : 1 chambre vendue ailleurs',
    );
    number?.click();
    await settle();
    expect(api.change).toHaveBeenCalledWith({
      action: 'SELL_ELSEWHERE',
      accommodationIds: [1],
      from: '2026-12-11',
      to: '2026-12-12',
      quantity: 1,
    });
    expect(host.querySelector('.bk-nb')?.textContent?.trim()).toBe('3');
    expect(host.querySelector('.bk-plus')).not.toBeNull();
    expect(toast.message()?.text).toBe('Chambre Jardin · 11 déc. : 3 à vendre');
  });

  it('closes a night from the status row and shows a refusal', async () => {
    const { host, settle } = await render();
    api.change.mockRejectedValueOnce(new ApiError(409, 'NOT_ENOUGH_ROOMS'));
    host.querySelector<HTMLButtonElement>('.bk-st')?.click();
    await settle();
    expect(api.change).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'CLOSE', accommodationIds: [1] }),
    );
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(
      "Il n'y a pas assez de chambres libres sur ces dates.",
    );
  });

  it('reads only without availability.edit', async () => {
    const { host, text } = await render('/availability', ['availability.view']);
    const buttons = [...host.querySelectorAll<HTMLButtonElement>('.bk-nb, .bk-st')];
    expect(buttons.length).toBeGreaterThan(0);
    expect(buttons.every((button) => button.disabled)).toBe(true);
    expect(text('.bk-tt .lnk')).toEqual([]);
    expect(host.querySelector('.add')).toBeNull();
    expect(host.textContent).toContain('Consultation seulement');
  });

  it('opens the night detail with links to the reservations', async () => {
    api.grid.mockImplementation((from, to) =>
      Promise.resolve(
        testGrid({
          from,
          count: Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000),
          cell: (id, night) =>
            id === 1 && night === '2026-12-12'
              ? {
                  freeRooms: 2,
                  booked: 2,
                  entries: [
                    {
                      kind: 'RESERVATION',
                      status: 'CONFIRMED',
                      reference: 'RY-0007',
                      guestName: 'Aminata Diop',
                      rooms: 2,
                      checkIn: '2026-12-12',
                      checkOut: '2026-12-14',
                    },
                  ],
                }
              : undefined,
        }),
      ),
    );
    const { host, settle, text, router } = await render();
    expect(text('.month .item__who')).toEqual(['Aminata Diop']);
    host.querySelector<HTMLButtonElement>('.bk-pill')?.click();
    await settle();
    const dialog = host.querySelector('dialog[open]');
    expect(dialog?.textContent).toContain('Nuit du samedi 12 décembre 2026');
    expect(dialog?.textContent).toContain('2 chambres libres sur 4 · 2 réservées');
    const link = dialog?.querySelector<HTMLAnchorElement>('a.item');
    expect(link?.getAttribute('href')).toBe('/reservations/RY-0007');
    link?.click();
    await settle();
    expect(router.url).toBe('/reservations/RY-0007');
  });

  it('edits an unavailability from the night detail', async () => {
    api.grid.mockImplementation((from, to) =>
      Promise.resolve(
        testGrid({
          from,
          count: Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000),
          cell: (id, night) =>
            id === 1 && night === '2026-12-20'
              ? {
                  freeRooms: 2,
                  maintenance: 2,
                  entries: [
                    {
                      kind: 'BLOCK',
                      type: 'MAINTENANCE',
                      quantity: 2,
                      source: null,
                      otherSource: null,
                      reason: 'WORKS',
                      note: 'Peinture',
                      batchId: testBatch().batchId,
                      from: '2026-12-20',
                      to: '2026-12-23',
                    },
                  ],
                }
              : undefined,
        }),
      ),
    );
    api.batch.mockResolvedValue(testBatch());
    const { host, settle } = await render();
    host.querySelector<HTMLButtonElement>('.bk-pill.is-block')?.click();
    await settle();
    host.querySelector<HTMLButtonElement>('dialog[open] button.item')?.click();
    await settle();
    expect(api.batch).toHaveBeenCalledWith(testBatch().batchId);
    expect(host.querySelector('dialog[open] h2')?.textContent?.trim()).toBe(
      "Modifier l'indisponibilité",
    );
  });
});
