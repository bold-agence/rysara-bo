import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { SessionService } from '../../core/auth/session.service';
import { RuntimeConfigService } from '../../core/config/runtime-config.service';
import { DashboardApi } from '../../core/dashboard/dashboard-api';
import { ApiError } from '../../core/http/api-error';
import { BadgesService } from '../../core/navigation/badges.service';
import { emptyDashboard, fakeDashboardApi, testDashboard } from '../../testing/dashboard-fakes';
import { fakeBadges, fakeReservationSession } from '../../testing/reservations-fakes';
import {
  DASHBOARD_REFRESH_MS,
  DASHBOARD_RETURN_MIN_MS,
  DashboardPageComponent,
} from './dashboard-page.component';

@Component({ template: 'Autre écran' })
class OtherStubComponent {}

const ALL = ['dashboard.view', 'reservations.manage', 'messages.read', 'availability.edit'];

const text = (element: Element | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

describe('DashboardPageComponent', () => {
  let api: ReturnType<typeof fakeDashboardApi>;
  let visibility: DocumentVisibilityState;

  beforeEach(() => {
    api = fakeDashboardApi();
    api.get.mockResolvedValue(testDashboard());
    visibility = 'visible';
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => visibility,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Reflect.deleteProperty(document, 'visibilityState');
  });

  async function render(permissions: readonly string[] = ALL) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'dashboard', component: DashboardPageComponent },
          { path: '**', component: OtherStubComponent },
        ]),
        { provide: DashboardApi, useValue: api },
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
    await harness.navigateByUrl('/dashboard');
    const settle = async () => {
      await harness.fixture.whenStable();
      await harness.fixture.whenStable();
    };
    await settle();
    const host = () => harness.routeNativeElement as HTMLElement;
    const hrefs = (selector: string) =>
      [...host().querySelectorAll(selector)].map((link) => link.getAttribute('href'));
    return { harness, host, hrefs, settle };
  }

  it('shows the day, the shortcuts and the four indicators like the template', async () => {
    const { host, hrefs } = await render();
    expect(text(host().querySelector('ry-page-header .lbl'))).toBe('Vendredi 11 décembre 2026');
    expect(text(host().querySelector('h1'))).toBe('Bonjour');
    expect([...host().querySelectorAll('.dash__actions > *')].map((item) => text(item))).toEqual([
      'Voir les réservations',
      '+ Nouvelle réservation',
    ]);
    expect(hrefs('.kpis a.kpi')).toEqual([
      '/reservations?status=PENDING',
      '/availability?from=2026-12-07',
      '/reservations?status=CONFIRMED',
      '/messages?unread=1',
    ]);
    expect(text(host().querySelector('[data-kpi="upcoming"]'))).toBe(
      'Séjours à venir 6 18 nuits au total',
    );
  });

  it('lists the requests to handle with « Ouvrir » and « Confirmer »', async () => {
    const { host, hrefs } = await render();
    const row = host().querySelector('.todo');
    expect(text(row)).toContain('Aminata Diop · RY-0001');
    expect(text(row)).toContain('Chambre Jardin · 20 → 23 déc. · 2 adultes');
    expect(text(row)).toContain('135 000 FCFA');
    expect(row?.querySelector('img')?.getAttribute('src')).toBe(
      'https://www.example.com/assets/rooms/jardin.webp',
    );
    expect(hrefs('.todo__actions a')).toEqual([
      '/reservations/RY-0001',
      '/reservations/RY-0001?action=confirm',
    ]);
    expect(text(host().querySelector('.todo__actions a'))).toBe('Ouvrir la demande RY-0001');
    expect(hrefs('#dash-todo + a')).toEqual(['/reservations?status=PENDING']);
  });

  it("puts today's arrival first, marked, and the past one last, greyed", async () => {
    const { host, hrefs } = await render();
    const rows = [...host().querySelectorAll('a.arrival')];
    expect(hrefs('a.arrival')).toEqual(['/reservations/RY-0002', '/reservations/RY-0003']);
    expect(rows[0]?.classList).toContain('is-today');
    // Pas d'étiquette « Aujourd'hui » : le bloc de date suffit (texte pour les lecteurs d'écran).
    expect(rows[0]?.querySelector('.arrival__tag')).toBeNull();
    expect(text(rows[0])).toContain("Moussa Sow (arrivée aujourd'hui)");
    expect(text(rows[0])).toContain('Arrivée prévue 14:30');
    expect(rows[1]?.classList).toContain('is-past');
    expect(text(rows[1])).toContain('mer 9 Awa Fall (arrivée passée)');
  });

  it('shows the unread messages and the week grid as links', async () => {
    const { host, hrefs } = await render();
    expect(text(host().querySelector('[aria-labelledby="dash-messages"] .card__head'))).toBe(
      'Messages 4 non lus',
    );
    expect(hrefs('a.message')).toEqual(['/messages/12']);
    expect(text(host().querySelector('#dash-week'))).toBe('Cette semaine · 7 – 13 déc.');
    expect(hrefs('#dash-week + a')).toEqual(['/availability?from=2026-12-07']);
    expect(
      [...host().querySelectorAll('.week__line--head .week__day')].map((day) => text(day)),
    ).toEqual(['lun 7', 'mar 8', 'mer 9', 'jeu 10', 'ven 11', 'sam 12', 'dim 13']);
    expect(host().querySelector('.week__day.is-today')?.textContent).toBe('ven 11');
    const cells = host().querySelectorAll('a.cell');
    expect(cells).toHaveLength(14);
    expect(cells[0]?.getAttribute('href')).toBe('/availability?from=2026-12-07');
    expect(cells[0]?.classList).toContain('is-past');
    expect(cells[0]?.getAttribute('aria-label')).toBe(
      'Chambre Jardin · nuit du lun. 7 déc. 2026 · 4 chambres libres sur 4 · nuit passée',
    );
  });

  it('hides the blocks the API leaves null and the actions without their permission', async () => {
    api.get.mockResolvedValue(
      testDashboard({
        counts: {
          pendingReservations: 3,
          arrivals: 2,
          upcomingStays: 6,
          upcomingNights: 18,
          unreadMessages: null,
        },
        unreadMessages: null,
        weekGrid: null,
      }),
    );
    const { host, hrefs } = await render(['dashboard.view', 'reservations.view']);
    expect(host().querySelector('[aria-labelledby="dash-messages"]')).toBeNull();
    expect(host().querySelector('[aria-labelledby="dash-week"]')).toBeNull();
    expect(host().querySelectorAll('.kpi')).toHaveLength(3);
    // Arrivées : pas d'accès aux disponibilités, l'indicateur n'est pas un lien.
    expect(host().querySelector('div.kpi[data-kpi="arrivals"]')).not.toBeNull();
    expect(hrefs('.kpis a.kpi')).toEqual([
      '/reservations?status=PENDING',
      '/reservations?status=CONFIRMED',
    ]);
    expect(host().querySelector('.kpis')?.classList).toContain('kpis--odd');
    expect(hrefs('.todo__actions a')).toEqual(['/reservations/RY-0001']);
    expect([...host().querySelectorAll('.dash__actions > *')].map((item) => text(item))).toEqual([
      'Voir les réservations',
    ]);
  });

  it('says so when no block matches the permissions', async () => {
    api.get.mockResolvedValue(emptyDashboard());
    const { host } = await render(['dashboard.view']);
    expect(text(host())).toContain('Aucun bloc du tableau de bord ne correspond à vos droits.');
    expect(host().querySelector('.kpis, .card__head, .dash__actions')).toBeNull();
  });

  it('shows the empty texts of the template', async () => {
    api.get.mockResolvedValue(
      testDashboard({
        toProcess: { total: 0, items: [] },
        arrivals: [],
        unreadMessages: { total: 0, items: [] },
      }),
    );
    const { host } = await render();
    expect(text(host())).toContain(
      'Tout est traité. Les nouvelles demandes du site apparaîtront ici.',
    );
    expect(text(host())).toContain('Aucune arrivée prévue cette semaine.');
    expect(text(host())).toContain('Messages Tout est lu');
    expect(text(host())).toContain('Aucun message non lu.');
  });

  it('offers to retry when the first reading fails', async () => {
    api.get.mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR'));
    const { host, settle } = await render();
    expect(host().querySelector('[role="alert"]')).not.toBeNull();
    const retry = [...host().querySelectorAll('button')].find(
      (button) => text(button) === 'Réessayer',
    );
    retry?.click();
    await settle();
    expect(api.get).toHaveBeenCalledTimes(2);
    expect(host().querySelector('.kpis')).not.toBeNull();
  });

  it('refreshes every 5 minutes while visible, and on return at most once a minute', async () => {
    const start = Date.now();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(start);
    await render();
    expect(api.get).toHaveBeenCalledTimes(1);
    const at = async (elapsed: number, state: DocumentVisibilityState) => {
      clock.mockReturnValue(start + elapsed);
      visibility = state;
      document.dispatchEvent(new Event('visibilitychange'));
      await Promise.resolve();
    };
    const timers = vi.spyOn(globalThis, 'setTimeout');
    const lastTimer = () =>
      timers.mock.calls.filter(([, delay]) => (delay ?? 0) >= DASHBOARD_RETURN_MIN_MS).at(-1);

    // Onglet caché puis rendu moins d'une minute après la lecture : pas relu.
    await at(1_000, 'hidden');
    await at(DASHBOARD_RETURN_MIN_MS / 2, 'visible');
    expect(api.get).toHaveBeenCalledTimes(1);
    // La lecture suivante reste prévue 5 minutes après la dernière.
    expect(lastTimer()?.[1]).toBe(DASHBOARD_REFRESH_MS - DASHBOARD_RETURN_MIN_MS / 2);

    // Retour après plus d'une minute : relu, puis la suivante prévue dans 5 minutes.
    await at(DASHBOARD_RETURN_MIN_MS * 3, 'hidden');
    await at(DASHBOARD_RETURN_MIN_MS * 3, 'visible');
    expect(api.get).toHaveBeenCalledTimes(2);
    await vi.waitFor(() => expect(lastTimer()?.[1]).toBe(DASHBOARD_REFRESH_MS));

    // L'échéance tombe pendant que l'onglet est caché : rien.
    const tick = lastTimer()?.[0] as () => void;
    visibility = 'hidden';
    tick();
    expect(api.get).toHaveBeenCalledTimes(2);
    // Onglet visible à l'échéance : relu.
    visibility = 'visible';
    tick();
    expect(api.get).toHaveBeenCalledTimes(3);
  });

  it('keeps the figures when a refresh fails', async () => {
    const { host, settle } = await render();
    api.get.mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR'));
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + DASHBOARD_REFRESH_MS);
    visibility = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
    visibility = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(api.get).toHaveBeenCalledTimes(2);
    expect(text(host().querySelector('.dash__stale'))).toMatch(
      /^Actualisation impossible : chiffres de \d+ h \d{2}\. Réessayer$/,
    );
    expect(host().querySelector('.kpis')).not.toBeNull();
  });

  it('stops refreshing once the screen is left', async () => {
    const { harness } = await render();
    await harness.navigateByUrl('/reservations');
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + DASHBOARD_REFRESH_MS);
    visibility = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
    visibility = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    await harness.fixture.whenStable();
    expect(api.get).toHaveBeenCalledTimes(1);
    expect(TestBed.inject(Router).url).toBe('/reservations');
  });
});
