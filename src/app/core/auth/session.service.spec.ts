import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { ApiError } from '../http/api-error';
import { AuthApi } from './auth-api';
import { REFRESH_LOCK } from './refresh-lock';
import { SessionChannel } from './session-channel';
import { ACCESS_TOKEN_MARGIN_MS, SessionService } from './session.service';
import {
  FakeChannel,
  FakeLock,
  fakeAuthApi,
  sessionRefused,
  testSession,
  testUser,
} from '../../testing/auth-fakes';

describe('SessionService', () => {
  let api: ReturnType<typeof fakeAuthApi>;
  let lock: FakeLock;
  let channel: FakeChannel;
  let navigate: ReturnType<typeof vi.fn>;

  function create(): SessionService {
    api = fakeAuthApi();
    lock = new FakeLock();
    channel = new FakeChannel();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthApi, useValue: api },
        { provide: REFRESH_LOCK, useValue: lock },
        { provide: SessionChannel, useValue: channel },
      ],
    });
    const router = TestBed.inject(Router);
    navigate = vi.fn().mockResolvedValue(true);
    router.navigate = navigate as unknown as Router['navigate'];
    router.navigateByUrl = vi.fn().mockResolvedValue(true) as unknown as Router['navigateByUrl'];
    return TestBed.inject(SessionService);
  }

  afterEach(() => vi.useRealTimers());

  it('restores the session from the cookie at startup', async () => {
    const session = create();
    api.refresh.mockResolvedValue(testSession('token-a'));
    await session.restore();
    expect(session.isAuthenticated()).toBe(true);
    expect(session.user()?.email).toBe('awa.diop@example.com');
    expect(session.freshAccessToken()).toBe('token-a');
  });

  it('stays anonymous when the cookie is refused or the API is unreachable', async () => {
    const session = create();
    api.refresh.mockRejectedValueOnce(sessionRefused());
    await session.restore();
    expect(session.isAuthenticated()).toBe(false);

    api.refresh.mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR'));
    await expect(session.restore()).resolves.toBeUndefined();
    expect(session.isAuthenticated()).toBe(false);
  });

  it('runs a single refresh at a time, inside the cross-tab lock', async () => {
    const session = create();
    let resolve!: (value: ReturnType<typeof testSession>) => void;
    api.refresh.mockReturnValue(new Promise((done) => (resolve = done)));
    const first = session.refresh();
    const second = session.refresh();
    expect(first).toBe(second);
    resolve(testSession('token-b'));
    await expect(first).resolves.toBe(true);
    expect(api.refresh).toHaveBeenCalledTimes(1);
    expect(lock.runs).toBe(1);

    api.refresh.mockResolvedValue(testSession('token-c'));
    await session.refresh();
    expect(api.refresh).toHaveBeenCalledTimes(2);
  });

  it('keeps the session on a network error during a refresh', async () => {
    const session = create();
    api.refresh.mockResolvedValueOnce(testSession('token-a'));
    await session.restore();
    api.refresh.mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR'));
    await expect(session.refresh()).rejects.toBeInstanceOf(ApiError);
    expect(session.isAuthenticated()).toBe(true);
  });

  it('renews the access token shortly before it expires', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-10T10:00:00Z') });
    const session = create();
    api.login.mockResolvedValue(testSession('token-1'));
    await session.login('awa.diop@example.com', 'secret-password', false);
    expect(channel.posted).toEqual(['signed-in']);
    await expect(session.validAccessToken()).resolves.toBe('token-1');
    expect(api.refresh).not.toHaveBeenCalled();

    vi.setSystemTime(Date.now() + 900_000 - ACCESS_TOKEN_MARGIN_MS + 1);
    api.refresh.mockResolvedValue(testSession('token-2'));
    await expect(session.validAccessToken()).resolves.toBe('token-2');
    expect(api.refresh).toHaveBeenCalledTimes(1);
  });

  it('sends the person back to the login page at the end of the session', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-10T10:00:00Z') });
    const session = create();
    api.login.mockResolvedValue(testSession('token-1'));
    await session.login('awa.diop@example.com', 'secret-password', true);
    await vi.advanceTimersByTimeAsync(8 * 3600_000);
    expect(session.isAuthenticated()).toBe(false);
    expect(navigate).toHaveBeenCalledWith(['/login'], {
      queryParams: { reason: 'expired', returnUrl: undefined },
    });
  });

  it('signs out here and tells the other tabs', async () => {
    const session = create();
    api.refresh.mockResolvedValue(testSession());
    await session.restore();
    await session.logout();
    expect(api.logout).toHaveBeenCalled();
    expect(session.isAuthenticated()).toBe(false);
    expect(channel.posted).toContain('signed-out');
    expect(navigate).toHaveBeenCalledWith(['/login'], {
      queryParams: { reason: 'signed-out', returnUrl: undefined },
    });
  });

  it('signs out everywhere, or reports the refusal', async () => {
    const session = create();
    api.refresh.mockResolvedValue(testSession());
    await session.restore();
    api.logoutAll.mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR'));
    await expect(session.logoutEverywhere()).rejects.toBeInstanceOf(ApiError);
    expect(session.isAuthenticated()).toBe(true);

    await session.logoutEverywhere();
    expect(session.isAuthenticated()).toBe(false);
    expect(navigate).toHaveBeenLastCalledWith(['/login'], {
      queryParams: { reason: 'signed-out-everywhere', returnUrl: undefined },
    });
  });

  it('follows a sign-out made in another tab', async () => {
    const session = create();
    api.refresh.mockResolvedValue(testSession());
    await session.restore();
    channel.receive('signed-out');
    expect(session.isAuthenticated()).toBe(false);
    expect(navigate).toHaveBeenCalledWith(['/login'], {
      queryParams: { reason: 'signed-out', returnUrl: undefined },
    });
  });

  it('answers permission questions from the profile', async () => {
    const session = create();
    api.refresh.mockResolvedValue(
      testSession('t', testUser({ permissions: ['reservations.view', 'messages.read'] })),
    );
    await session.restore();
    expect(session.can('reservations.view')).toBe(true);
    expect(session.can('reservations.manage', 'messages.read')).toBe(true);
    expect(session.can('users.manage')).toBe(false);
    expect(session.can()).toBe(true);
    expect(session.isSuperadmin()).toBe(false);
  });

  it('keeps the new token after a password change', async () => {
    const session = create();
    api.refresh.mockResolvedValue(testSession('old'));
    await session.restore();
    api.changePassword.mockResolvedValue({ accessToken: 'new', expiresIn: 900 });
    await session.changePassword('old-password', 'new-password-1');
    expect(session.freshAccessToken()).toBe('new');
  });
});
