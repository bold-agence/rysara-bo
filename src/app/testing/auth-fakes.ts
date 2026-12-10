import { Subject } from 'rxjs';
import { ApiError } from '../core/http/api-error';
import { AuthApi } from '../core/auth/auth-api';
import { RefreshLock } from '../core/auth/refresh-lock';
import { SessionChannel, SessionMessage } from '../core/auth/session-channel';
import { SessionResponse, UserProfile } from '../core/auth/session.model';
import { PermissionCode } from '../core/auth/permissions';

/** Profil de test (données inventées, @example.com). */
export function testUser(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    id: 1,
    firstName: 'Awa',
    lastName: 'Diop',
    email: 'awa.diop@example.com',
    phone: null,
    status: 'ACTIVE',
    isSuperadmin: false,
    permissions: [] as PermissionCode[],
    lastLoginAt: null,
    createdAt: '2026-12-01T09:00:00.000Z',
    ...overrides,
  };
}

/** Réponse de session de test : jeton de 15 min, session de 8 h. */
export function testSession(
  token = 'access-1',
  user: UserProfile = testUser(),
  now = Date.now(),
): SessionResponse {
  return {
    accessToken: token,
    expiresIn: 900,
    sessionExpiresAt: new Date(now + 8 * 3600_000).toISOString(),
    user,
  };
}

/** Fausse API d'authentification : chaque méthode est un vi.fn() à régler dans le test. */
export function fakeAuthApi() {
  return {
    login: vi.fn<AuthApi['login']>(),
    refresh: vi.fn<AuthApi['refresh']>(),
    logout: vi.fn<AuthApi['logout']>().mockResolvedValue(undefined),
    logoutAll: vi.fn<AuthApi['logoutAll']>().mockResolvedValue(undefined),
    me: vi.fn<AuthApi['me']>(),
    changePassword: vi.fn<AuthApi['changePassword']>(),
    forgotPassword: vi.fn<AuthApi['forgotPassword']>(),
    resetPassword: vi.fn<AuthApi['resetPassword']>(),
    getInvitation: vi.fn<AuthApi['getInvitation']>(),
    acceptInvitation: vi.fn<AuthApi['acceptInvitation']>(),
  };
}

export const sessionRefused = () => new ApiError(401, 'SESSION_EXPIRED');

/** Verrou de test : compte les passages et exécute les tâches l'une après l'autre. */
export class FakeLock implements RefreshLock {
  runs = 0;
  private queue: Promise<unknown> = Promise.resolve();

  run<T>(task: () => Promise<T>): Promise<T> {
    this.runs++;
    const result = this.queue.then(task);
    this.queue = result.catch(() => undefined);
    return result;
  }
}

/** Canal de test entre onglets : `posted` garde les messages envoyés, `receive` en simule un. */
export class FakeChannel implements Pick<SessionChannel, 'messages' | 'post'> {
  readonly posted: SessionMessage[] = [];
  private readonly incoming = new Subject<SessionMessage>();
  readonly messages = this.incoming.asObservable();

  post(message: SessionMessage): void {
    this.posted.push(message);
  }

  receive(message: SessionMessage): void {
    this.incoming.next(message);
  }
}
