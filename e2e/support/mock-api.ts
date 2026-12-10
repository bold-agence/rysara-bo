/**
 * API simulée pour les captures, le balayage des largeurs et les mesures de fluidité : les pages
 * s'affichent toujours avec les mêmes données, sans appel limité à l'API de test. Les parcours
 * réels (connexion, e-mails) sont vérifiés à part, dans e2e/auth, sur l'API de test.
 */
import { Page, Route } from '@playwright/test';
import { E2E } from './env';

export interface MockUser {
  readonly id?: number;
  readonly firstName: string;
  readonly lastName: string;
  readonly email: string;
  readonly isSuperadmin?: boolean;
  readonly permissions?: readonly string[];
}

/** Personne de démonstration : données inventées (@example.com). */
export const DEMO_USER: MockUser = {
  firstName: 'Mariama',
  lastName: 'Sarr',
  email: 'mariama.sarr@example.com',
  isSuperadmin: false,
  permissions: ['reservations.view', 'messages.read', 'messages.reply'],
};

export function profile(user: MockUser) {
  return {
    id: user.id ?? 1,
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    phone: null,
    status: 'ACTIVE',
    isSuperadmin: user.isSuperadmin ?? false,
    permissions: user.permissions ?? [],
    lastLoginAt: null,
    createdAt: '2026-01-05T09:00:00.000Z',
  };
}

export const API_PATTERN = new RegExp(`^${E2E.apiUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/`);

export function json(route: Route, status: number, body: unknown): Promise<void> {
  return route.fulfill({
    status,
    contentType: 'application/json',
    headers: {
      'access-control-allow-origin': E2E.boUrl,
      'access-control-allow-credentials': 'true',
    },
    body: JSON.stringify(body),
  });
}

/**
 * Simule l'API : session ouverte pour `user` (ou aucune session), connexion refusée
 * (identifiants faux), le reste refusé en 404.
 */
export async function mockApi(page: Page, user: MockUser | null): Promise<void> {
  await page.route(API_PATTERN, (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') {
      return route.fulfill({
        status: 204,
        headers: {
          'access-control-allow-origin': E2E.boUrl,
          'access-control-allow-credentials': 'true',
          'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE',
          'access-control-allow-headers': 'Authorization, Content-Type',
        },
      });
    }
    const path = new URL(request.url()).pathname.replace(/^.*\/api/, '');
    if (path === '/auth/refresh') {
      return user
        ? json(route, 200, {
            accessToken: 'mock-access-token',
            expiresIn: 900,
            sessionExpiresAt: new Date(Date.now() + 8 * 3_600_000).toISOString(),
            user: profile(user),
          })
        : json(route, 401, {
            statusCode: 401,
            code: 'SESSION_EXPIRED',
            message: 'Session expired',
          });
    }
    if (path === '/auth/me' && user) {
      return json(route, 200, profile(user));
    }
    if (path === '/auth/login') {
      return json(route, 401, {
        statusCode: 401,
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid credentials',
      });
    }
    if (path === '/admin/badges') {
      return json(route, 200, { pendingReservations: 3, unreadMessages: 2 });
    }
    return json(route, 404, { statusCode: 404, code: 'NOT_FOUND', message: 'Not found' });
  });
}
