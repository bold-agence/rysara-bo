import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  RedirectCommand,
  Router,
  RouterStateSnapshot,
  UrlSegment,
  UrlTree,
  provideRouter,
} from '@angular/router';
import { AuthApi } from './auth-api';
import { permissionGuard, redirectToLogin } from './guards';
import { SessionService } from './session.service';
import { fakeAuthApi, testSession, testUser } from '../../testing/auth-fakes';

describe('guards', () => {
  let api: ReturnType<typeof fakeAuthApi>;

  beforeEach(() => {
    api = fakeAuthApi();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AuthApi, useValue: api }],
    });
  });

  async function signIn(permissions: string[], isSuperadmin = false): Promise<void> {
    api.refresh.mockResolvedValue(
      testSession('t', testUser({ permissions: permissions as never, isSuperadmin })),
    );
    await TestBed.inject(SessionService).restore();
  }

  function runPermissionGuard(data: object) {
    const route = { data } as unknown as ActivatedRouteSnapshot;
    return TestBed.runInInjectionContext(() => permissionGuard(route, {} as RouterStateSnapshot));
  }

  it('lets a person with one of the permissions in', async () => {
    await signIn(['reservations.view']);
    expect(runPermissionGuard({ permissions: ['reservations.view', 'reservations.manage'] })).toBe(
      true,
    );
  });

  it('shows the forbidden page at the same address otherwise', async () => {
    await signIn(['messages.read']);
    const result = runPermissionGuard({ permissions: ['reservations.view'] });
    expect(result).toBeInstanceOf(RedirectCommand);
    const command = result as RedirectCommand;
    expect(TestBed.inject(Router).serializeUrl(command.redirectTo as UrlTree)).toBe('/forbidden');
    expect(command.navigationBehaviorOptions?.skipLocationChange).toBe(true);
  });

  it('reserves superadmin screens to the superadmin', async () => {
    await signIn(['users.manage']);
    expect(runPermissionGuard({ superadminOnly: true })).toBeInstanceOf(RedirectCommand);
    TestBed.resetTestingModule();
    api = fakeAuthApi();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AuthApi, useValue: api }],
    });
    await signIn([], true);
    expect(runPermissionGuard({ superadminOnly: true })).toBe(true);
  });

  it('sends an anonymous visitor to the login page with the requested address', () => {
    const tree = TestBed.runInInjectionContext(() =>
      redirectToLogin({
        url: [new UrlSegment('reservations', {}), new UrlSegment('RY-0001', {})],
        queryParams: { tab: 'mail' },
        fragment: null,
      } as never),
    ) as UrlTree;
    const router = TestBed.inject(Router);
    expect(router.serializeUrl(tree)).toBe(
      '/login?returnUrl=%2Freservations%2FRY-0001%3Ftab%3Dmail',
    );
  });
});
