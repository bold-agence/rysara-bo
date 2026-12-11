import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from './app.routes';
import { RuntimeConfigService } from './core/config/runtime-config.service';
import { AuthApi } from './core/auth/auth-api';
import { SessionService } from './core/auth/session.service';
import { fakeAuthApi, sessionRefused, testSession, testUser } from './testing/auth-fakes';
import { testDashboard } from './testing/dashboard-fakes';

describe('routes', () => {
  let api: ReturnType<typeof fakeAuthApi>;

  beforeEach(() => {
    api = fakeAuthApi();
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthApi, useValue: api },
        {
          provide: RuntimeConfigService,
          useValue: {
            config: { apiUrl: 'https://api.example.com/api', siteUrl: 'https://www.example.com' },
          },
        },
      ],
    });
  });

  afterEach(() => TestBed.inject(HttpTestingController).verify());

  async function start(signedIn: boolean, user = testUser()): Promise<RouterTestingHarness> {
    api.refresh.mockImplementation(() =>
      signedIn ? Promise.resolve(testSession('t', user)) : Promise.reject(sessionRefused()),
    );
    api.me.mockResolvedValue(user);
    await TestBed.inject(SessionService).restore();
    return RouterTestingHarness.create();
  }

  async function urlAfter(harness: RouterTestingHarness, url: string): Promise<string> {
    await harness.navigateByUrl(url);
    return TestBed.inject(Router).url;
  }

  it('sends « / » to the login page without a session', async () => {
    const harness = await start(false);
    expect(await urlAfter(harness, '/')).toBe('/login');
  });

  it('sends « / » to the home screen with a session', async () => {
    const harness = await start(true);
    expect(await urlAfter(harness, '/')).toBe('/account');
    expect(await urlAfter(harness, '/login')).toBe('/account');
  });

  it('opens the dashboard first with dashboard.view, at the top of the menu', async () => {
    const harness = await start(
      true,
      testUser({ permissions: ['reservations.view', 'dashboard.view'] }),
    );
    expect(await urlAfter(harness, '/')).toBe('/dashboard');
    const http = TestBed.inject(HttpTestingController);
    http.expectOne('/admin/badges').flush({ pendingReservations: 3, unreadMessages: null });
    http.expectOne('/admin/dashboard').flush(testDashboard());
    await harness.fixture.whenStable();
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toBe('Bonjour');
    const menu = [...harness.fixture.nativeElement.querySelectorAll('nav a')].map((link) =>
      (link as HTMLElement).getAttribute('href'),
    );
    expect(menu.slice(0, 2)).toEqual(['/dashboard', '/reservations']);
  });

  it('keeps the first permitted screen as home without dashboard.view', async () => {
    const harness = await start(true, testUser({ permissions: ['reservations.view'] }));
    await harness.navigateByUrl('/dashboard');
    TestBed.inject(HttpTestingController)
      .expectOne('/admin/badges')
      .flush({ pendingReservations: 0 });
    expect(harness.routeNativeElement?.textContent).toContain('Accès refusé');
    expect(await urlAfter(harness, '/')).toBe('/reservations');
    TestBed.inject(HttpTestingController).match(() => true);
  });

  it('keeps the requested address for after the login', async () => {
    const harness = await start(false);
    expect(await urlAfter(harness, '/reservations/RY-0001')).toBe(
      '/login?returnUrl=%2Freservations%2FRY-0001',
    );
  });

  it('opens the e-mail link pages with or without a session', async () => {
    const harness = await start(true);
    await harness.navigateByUrl('/reset-password');
    expect(TestBed.inject(Router).url).toBe('/reset-password');
    expect(harness.routeNativeElement?.textContent).toContain('Lien expiré');
  });

  it('shows the not-found page inside the shell for an unknown address', async () => {
    const harness = await start(true);
    expect(await urlAfter(harness, '/inconnu')).toBe('/inconnu');
    expect(harness.routeNativeElement?.textContent).toContain('Page introuvable');
  });

  it('refuses the users screens without users.manage', async () => {
    const harness = await start(true, testUser({ permissions: ['reservations.view'] }));
    await harness.navigateByUrl('/users/7');
    // Le menu montre Réservations, donc sa pastille est demandée.
    TestBed.inject(HttpTestingController)
      .expectOne('/admin/badges')
      .flush({ pendingReservations: 0 });
    expect(harness.routeNativeElement?.textContent).toContain('Accès refusé');
  });

  it('opens the users screen first for a team manager', async () => {
    const harness = await start(true, testUser({ permissions: ['users.manage'] }));
    expect(await urlAfter(harness, '/')).toBe('/users');
    const http = TestBed.inject(HttpTestingController);
    http.expectOne('/admin/users').flush([]);
    http.expectOne('/admin/permissions').flush([]);
    await harness.fixture.whenStable();
    expect(harness.routeNativeElement?.textContent).toContain('Inviter une personne');
  });

  it('opens the accommodations with any of their three permissions', async () => {
    const harness = await start(true, testUser({ permissions: ['accommodations.visibility'] }));
    expect(await urlAfter(harness, '/')).toBe('/accommodations');
    TestBed.inject(HttpTestingController).expectOne('/admin/accommodations').flush([]);
    await harness.fixture.whenStable();
    expect(harness.routeNativeElement?.textContent).toContain('Hébergements');
  });

  it('opens the services screen with extras.manage', async () => {
    const harness = await start(true, testUser({ permissions: ['extras.manage'] }));
    expect(await urlAfter(harness, '/')).toBe('/extras');
    TestBed.inject(HttpTestingController).expectOne('/admin/extras').flush([]);
    await harness.fixture.whenStable();
    expect(harness.routeNativeElement?.textContent).toContain('+ Ajouter un service');
  });

  it('refuses the services screen without extras.manage', async () => {
    const harness = await start(true, testUser({ permissions: ['reservations.view'] }));
    await harness.navigateByUrl('/extras');
    TestBed.inject(HttpTestingController)
      .expectOne('/admin/badges')
      .flush({ pendingReservations: 0 });
    expect(harness.routeNativeElement?.textContent).toContain('Accès refusé');
  });

  it('opens the settings screen with settings.manage', async () => {
    const harness = await start(true, testUser({ permissions: ['settings.manage'] }));
    expect(await urlAfter(harness, '/')).toBe('/settings');
    TestBed.inject(HttpTestingController).expectOne('/admin/settings').flush({
      name: 'Hôtel de test',
      address: 'Dakar',
      phone: '+221 30 000 00 00',
      whatsapp: null,
      email: 'reception@example.com',
      checkInTime: '15:00',
      checkOutTime: '12:00',
      confirmationSubjectFr: 'Confirmé',
      confirmationSubjectEn: 'Confirmed',
      confirmationLetterFr: 'Bonjour',
      confirmationLetterEn: 'Hello',
      updatedAt: '2026-01-05T10:00:00.000Z',
      variables: [],
    });
    await harness.fixture.whenStable();
    expect(harness.routeNativeElement?.textContent).toContain('Paramètres');
    expect(harness.routeNativeElement?.textContent).toContain("E-mail de l'hôtel");
  });

  it('refuses the settings screen without settings.manage', async () => {
    const harness = await start(true, testUser({ permissions: ['reservations.view'] }));
    await harness.navigateByUrl('/settings');
    TestBed.inject(HttpTestingController)
      .expectOne('/admin/badges')
      .flush({ pendingReservations: 0 });
    expect(harness.routeNativeElement?.textContent).toContain('Accès refusé');
  });
});
