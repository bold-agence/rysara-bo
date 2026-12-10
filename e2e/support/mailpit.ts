/**
 * Lecture des e-mails de l'API de test dans Mailpit (E2E_MAILPIT_URL), en lecture seule : aucun
 * message n'est supprimé. Les adresses des tests sont uniques (@example.com) et seuls les messages
 * reçus après le début du test sont pris en compte.
 */
import { expect } from '@playwright/test';
import { E2E } from './env';

interface MailpitSummary {
  readonly ID: string;
  readonly Subject: string;
  readonly Created: string;
}

export interface MailpitMessage {
  readonly Subject: string;
  readonly Text: string;
  readonly HTML: string;
}

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(`${E2E.mailpitUrl}${path}`);
  if (!response.ok) {
    throw new Error(`Mailpit ${path} answered ${response.status}`);
  }
  return (await response.json()) as T;
}

/** Dernier message reçu par `to` après `since`, dont le sujet est `subject` (attente 20 s). */
export function waitForMail(to: string, subject: string, since: Date): Promise<MailpitMessage> {
  return waitForMatchingMail(
    `to:"${to}"`,
    (found) => found === subject,
    since,
    `"${subject}" to ${to}`,
  );
}

/**
 * Dernier message reçu après `since` qui répond à la recherche Mailpit `query` (ex.
 * `subject:"Nouvelle demande RY-0001"`) et dont le sujet passe `matches` (attente 20 s).
 */
export async function waitForMatchingMail(
  query: string,
  matches: (subject: string) => boolean,
  since: Date,
  description = query,
): Promise<MailpitMessage> {
  let found: MailpitSummary | undefined;
  await expect
    .poll(
      async () => {
        const { messages } = await getJson<{ messages: MailpitSummary[] }>(
          `/api/v1/search?query=${encodeURIComponent(query)}&limit=20`,
        );
        found = messages.find(
          // Une seconde de marge : l'horloge de Mailpit (conteneur) et celle des tests.
          (message) =>
            matches(message.Subject) && Date.parse(message.Created) >= since.getTime() - 1000,
        );
        return found !== undefined;
      },
      { message: `e-mail ${description}`, timeout: 20_000, intervals: [250, 500, 1000] },
    )
    .toBe(true);
  return getJson<MailpitMessage>(`/api/v1/message/${found!.ID}`);
}

/**
 * Lien du back-office contenu dans l'e-mail (chemin `path`, ex. /reset-password). Il doit commencer
 * par l'origine du back-office des tests : c'est l'ADMIN_URL de l'API de test.
 */
export function backOfficeLink(message: MailpitMessage, path: string): string {
  const escaped = E2E.boUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`${escaped}${path}\\?token=[\\w-]+`);
  const link = pattern.exec(message.Text)?.[0] ?? pattern.exec(message.HTML)?.[0];
  if (!link) {
    throw new Error(`No ${E2E.boUrl}${path}?token=… link in "${message.Subject}"`);
  }
  return link;
}

export const MAIL_SUBJECTS = {
  invitation: 'Invitation au back-office Rysara',
  reset: 'Réinitialisation de votre mot de passe Rysara',
} as const;
