import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthApi } from './auth-api';
import { authInterceptor } from './auth.interceptor';
import { REFRESH_LOCK } from './refresh-lock';
import { SessionChannel } from './session-channel';
import { SessionService } from './session.service';
import {
  FakeChannel,
  FakeLock,
  fakeAuthApi,
  sessionRefused,
  testSession,
} from '../../testing/auth-fakes';

/** Laisse passer les promesses en attente (jeton, rafraîchissement) avant de lire les requêtes. */
const flushPromises = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('authInterceptor', () => {
  let api: ReturnType<typeof fakeAuthApi>;
  let http: HttpClient;
  let backend: HttpTestingController;
  let session: SessionService;
  let navigate: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    api = fakeAuthApi();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: AuthApi, useValue: api },
        { provide: REFRESH_LOCK, useValue: new FakeLock() },
        { provide: SessionChannel, useValue: new FakeChannel() },
      ],
    });
    navigate = vi.fn().mockResolvedValue(true);
    TestBed.inject(Router).navigate = navigate as unknown as Router['navigate'];
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
    session = TestBed.inject(SessionService);
    api.refresh.mockResolvedValueOnce(testSession('token-1'));
    await session.restore();
  });

  afterEach(() => backend.verify());

  it('adds the access token', async () => {
    const response = firstValueFrom(http.get('/admin/badges'));
    await flushPromises();
    const request = backend.expectOne('/admin/badges');
    expect(request.request.headers.get('Authorization')).toBe('Bearer token-1');
    request.flush({ ok: true });
    await expect(response).resolves.toEqual({ ok: true });
  });

  it('refreshes once and retries after TOKEN_EXPIRED', async () => {
    api.refresh.mockResolvedValueOnce(testSession('token-2'));
    const response = firstValueFrom(http.get('/auth/me'));
    await flushPromises();
    backend
      .expectOne('/auth/me')
      .flush({ code: 'TOKEN_EXPIRED' }, { status: 401, statusText: 'Unauthorized' });
    await flushPromises();
    const retry = backend.expectOne('/auth/me');
    expect(retry.request.headers.get('Authorization')).toBe('Bearer token-2');
    retry.flush({ id: 1 });
    await expect(response).resolves.toEqual({ id: 1 });
    expect(api.refresh).toHaveBeenCalledTimes(2);
  });

  it('sends the person to the login page when the session is refused', async () => {
    api.refresh.mockRejectedValueOnce(sessionRefused());
    const response = firstValueFrom(http.get('/auth/me'));
    await flushPromises();
    backend
      .expectOne('/auth/me')
      .flush({ code: 'INVALID_TOKEN' }, { status: 401, statusText: 'Unauthorized' });
    await expect(response).rejects.toMatchObject({ code: 'SESSION_EXPIRED' });
    expect(session.isAuthenticated()).toBe(false);
    expect(navigate).toHaveBeenCalledWith(['/login'], expect.anything());
  });

  it('does not retry other errors, and reloads the profile on PERMISSION_DENIED', async () => {
    api.me.mockResolvedValue(testSession().user);
    const response = firstValueFrom(http.get('/admin/users'));
    await flushPromises();
    backend
      .expectOne('/admin/users')
      .flush({ code: 'PERMISSION_DENIED' }, { status: 403, statusText: 'Forbidden' });
    await expect(response).rejects.toBeTruthy();
    expect(api.me).toHaveBeenCalled();
    expect(api.refresh).toHaveBeenCalledTimes(1);
  });
});
