/**
 * Comptes de l'équipe créés pour les tests de l'écran Utilisateurs, sur l'API de test : invitation
 * par le superadmin, lien lu dans Mailpit, mot de passe choisi (tiré au hasard, jamais écrit).
 */
import { expect } from '@playwright/test';
import { ApiSession } from './api-session';
import { randomPassword } from './auth';
import { E2E } from './env';
import { MAIL_SUBJECTS, backOfficeLink, waitForMail } from './mailpit';
import { throttleSlot } from './throttle';

export interface Person {
  readonly firstName: string;
  readonly lastName: string;
  readonly email: string;
  readonly permissions: readonly string[];
}

export interface Account extends Person {
  readonly id: number;
  /** Absent pour une invitation laissée en attente. */
  readonly password?: string;
}

/** Fiche d'une personne telle que l'API la renvoie au gestionnaire (`UserSummary`). */
export interface Summary {
  readonly id: number;
  readonly email: string;
  readonly status: 'ACTIVE' | 'INVITED' | 'DISABLED';
  readonly isSuperadmin: boolean;
  readonly permissions: string[];
}

/** Jeton d'un lien d'invitation (`…/accept-invitation?token=…`). */
export function linkToken(link: string): string {
  const token = new URL(link).searchParams.get('token');
  if (!token) {
    throw new Error(`No token in ${link}`);
  }
  return token;
}

/** Jeton de la dernière invitation reçue par `email` depuis `since`. */
export async function invitationToken(email: string, since: Date): Promise<string> {
  const mail = await waitForMail(email, MAIL_SUBJECTS.invitation, since);
  return linkToken(backOfficeLink(mail, '/accept-invitation'));
}

/** Statut HTTP de `GET /auth/invitation` (200 : lien valable). */
export async function invitationStatus(token: string): Promise<number> {
  const response = await fetch(`${E2E.apiUrl}/auth/invitation?token=${encodeURIComponent(token)}`);
  return response.status;
}

/** Invite la personne ; avec `accept`, accepte l'invitation avec un mot de passe tiré au hasard. */
export async function createAccount(
  admin: ApiSession,
  person: Person,
  accept: boolean,
): Promise<Account> {
  const since = new Date();
  await throttleSlot('invitations');
  const { id } = await admin.json<{ id: number }>('POST', '/admin/users/invitations', person);
  if (!accept) {
    return { ...person, id };
  }
  const token = await invitationToken(person.email, since);
  const password = randomPassword();
  await throttleSlot('accept-invitation');
  const response = await fetch(`${E2E.apiUrl}/auth/accept-invitation`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token, password }),
  });
  expect(response.status, `accept-invitation: ${await response.clone().text()}`).toBe(200);
  return { ...person, id, password };
}
