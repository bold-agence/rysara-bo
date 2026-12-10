/**
 * Équipe simulée pour les écrans Utilisateurs (captures, balayage des largeurs, fluidité) : liste,
 * fiches et catalogue des permissions. Données inventées (@example.com). S'ajoute à mockApi() : les
 * autres adresses (session, préflight CORS) restent traitées par lui.
 */
import { Page } from '@playwright/test';
import { API_PATTERN, MockUser, json, profile } from './mock-api';

/** Catalogue de l'API (`GET /admin/permissions`), dans son ordre. */
export const MOCK_CATALOG = [
  { code: 'dashboard.view', module: 'dashboard', label: 'Voir le tableau de bord' },
  { code: 'reservations.view', module: 'reservations', label: 'Voir les réservations' },
  { code: 'reservations.manage', module: 'reservations', label: 'Gérer les réservations' },
  { code: 'availability.view', module: 'availability', label: 'Voir les disponibilités' },
  { code: 'availability.edit', module: 'availability', label: 'Modifier les disponibilités' },
  {
    code: 'accommodations.content',
    module: 'accommodations',
    label: "Modifier le contenu et l'ordre des hébergements",
  },
  {
    code: 'accommodations.pricing',
    module: 'accommodations',
    label: 'Modifier les prix, le stock et les capacités des hébergements',
  },
  {
    code: 'accommodations.visibility',
    module: 'accommodations',
    label: 'Mettre en ligne ou masquer les hébergements',
  },
  { code: 'extras.manage', module: 'extras', label: 'Gérer les services' },
  { code: 'messages.read', module: 'messages', label: 'Lire les messages' },
  { code: 'messages.reply', module: 'messages', label: 'Répondre aux messages' },
  { code: 'users.manage', module: 'users', label: "Gérer l'équipe" },
  { code: 'settings.manage', module: 'settings', label: "Gérer les paramètres de l'hôtel" },
] as const;

export const ALL_PERMISSIONS: readonly string[] = MOCK_CATALOG.map(({ code }) => code);

/** Personne de l'équipe vue par un gestionnaire (`UserSummary`). */
export interface MockSummary {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  status: 'ACTIVE' | 'INVITED' | 'DISABLED';
  isSuperadmin: boolean;
  permissions: string[];
  lastLoginAt: string | null;
  createdAt: string;
  invitationExpiresAt: string | null;
  canManage: boolean;
}

export function summary(
  user: MockUser & { id: number },
  extra: Partial<Omit<MockSummary, 'id'>> = {},
): MockSummary {
  return {
    ...profile(user),
    id: user.id,
    status: 'ACTIVE',
    permissions: user.isSuperadmin ? [...ALL_PERMISSIONS] : [...(user.permissions ?? [])],
    invitationExpiresAt: null,
    canManage: true,
    lastLoginAt: '2026-11-06T09:30:00.000Z',
    ...extra,
  };
}

/** Superadmin de démonstration : la personne connectée sur les écrans de l'équipe. */
export const TEAM_SUPERADMIN: MockUser & { id: number } = {
  id: 1,
  firstName: 'Mariama',
  lastName: 'Sarr',
  email: 'mariama.sarr@example.com',
  isSuperadmin: true,
  permissions: ALL_PERMISSIONS,
};

/** Gestionnaire aux droits limités (cases grisées). */
export const TEAM_MANAGER: MockUser & { id: number } = {
  id: 2,
  firstName: 'Awa',
  lastName: 'Ndiaye',
  email: 'awa.ndiaye@example.com',
  permissions: ['users.manage', 'reservations.view', 'reservations.manage', 'messages.read'],
};

/** Équipe de démonstration, dans l'ordre de l'API (superadmin d'abord, puis nom et prénom). */
export function demoTeam(actorId: number): MockSummary[] {
  const team = [
    summary(TEAM_SUPERADMIN, { lastLoginAt: '2026-12-09T08:10:00.000Z' }),
    summary({
      id: 4,
      firstName: 'Fatou',
      lastName: 'Ba',
      email: 'fatou.ba@example.com',
      permissions: ['reservations.view', 'messages.read', 'messages.reply'],
    }),
    summary(
      {
        id: 5,
        firstName: 'Ousmane',
        lastName: 'Diop',
        email: 'ousmane.diop@example.com',
        permissions: ['dashboard.view'],
      },
      { status: 'DISABLED', lastLoginAt: '2026-10-21T17:45:00.000Z' },
    ),
    summary(
      {
        id: 6,
        firstName: 'Khady',
        lastName: 'Faye',
        email: 'khady.faye@example.com',
        permissions: ['reservations.view'],
      },
      { status: 'INVITED', lastLoginAt: null, invitationExpiresAt: '2099-01-12T10:00:00.000Z' },
    ),
    summary(TEAM_MANAGER, { lastLoginAt: '2026-12-08T11:20:00.000Z' }),
  ];
  return team.map((member) => ({
    ...member,
    canManage:
      member.id !== actorId &&
      !member.isSuperadmin &&
      (actorId === TEAM_SUPERADMIN.id || !member.permissions.includes('users.manage')),
  }));
}

/** Équipe nombreuse (mesures de fluidité). */
export function largeTeam(actorId: number, size: number): MockSummary[] {
  const extra = Array.from({ length: size }, (_, index) =>
    summary(
      {
        id: 100 + index,
        firstName: `Prénom${index}`,
        lastName: `Nom${index}`,
        email: `personne.${index}@example.com`,
        permissions: ALL_PERMISSIONS.slice(0, index % 12).filter((code) => code !== 'users.manage'),
      },
      { status: index % 7 === 0 ? 'INVITED' : 'ACTIVE' },
    ),
  );
  return [...demoTeam(actorId), ...extra];
}

/**
 * Simule `/admin/users`, `/admin/users/:id` et `/admin/permissions` (catalogue en erreur 503 si
 * `catalogError`). À appeler après mockApi().
 */
export async function mockTeam(
  page: Page,
  team: MockSummary[],
  options: { catalogError?: boolean } = {},
): Promise<void> {
  await page.route(API_PATTERN, (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace(/^.*\/api/, '');
    if (request.method() !== 'GET') {
      return route.fallback();
    }
    if (path === '/admin/permissions') {
      return options.catalogError
        ? json(route, 503, { statusCode: 503, code: 'INTERNAL_ERROR', message: 'Unavailable' })
        : json(route, 200, MOCK_CATALOG);
    }
    if (path === '/admin/users') {
      return json(route, 200, team);
    }
    const match = /^\/admin\/users\/(\d+)$/.exec(path);
    if (match) {
      const member = team.find(({ id }) => id === Number(match[1]));
      return member
        ? json(route, 200, member)
        : json(route, 404, { statusCode: 404, code: 'USER_NOT_FOUND', message: 'Not found' });
    }
    return route.fallback();
  });
}
