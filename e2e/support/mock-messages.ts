/**
 * Messages simulés pour les captures, le balayage des largeurs et les mesures de fluidité : liste
 * (dossier, non lus, sujet, recherche et pages appliqués ici), messages ouverts et modèle de
 * réponse. Données inventées (@example.com), reçues en décembre 2026. S'ajoute à mockApi() : les
 * autres adresses (session, préflight CORS) restent traitées par lui.
 */
import { Page } from '@playwright/test';
import { API_PATTERN, MockUser, json } from './mock-api';

/** Peut lire et répondre. */
export const MESSAGES_MANAGER: MockUser & { id: number } = {
  id: 3,
  firstName: 'Mariama',
  lastName: 'Sarr',
  email: 'mariama.sarr@example.com',
  permissions: ['messages.read', 'messages.reply'],
};

/** Lecture seule. */
export const MESSAGES_READER: MockUser & { id: number } = {
  id: 4,
  firstName: 'Fatou',
  lastName: 'Ba',
  email: 'fatou.ba@example.com',
  permissions: ['messages.read'],
};

type Subject = 'STAY' | 'EVENT' | 'RESTAURANT' | 'OTHER';

const SUBJECT_LABELS: Record<Subject, string> = {
  STAY: 'Un séjour',
  EVENT: 'Un séminaire ou un événement',
  RESTAURANT: 'Le restaurant',
  OTHER: 'Autre',
};

interface MockReply {
  readonly id: number;
  readonly recipient: string;
  readonly subject: string;
  readonly body: string;
  readonly emailStatus: 'PENDING' | 'SENT' | 'FAILED';
  readonly sentAt: string;
  readonly sentBy: { id: number; firstName: string; lastName: string } | null;
}

export interface MockMessage {
  readonly id: number;
  readonly fullName: string;
  readonly email: string;
  readonly phone: string | null;
  readonly subject: Subject;
  readonly language: 'fr' | 'en';
  readonly isRead: boolean;
  readonly isArchived: boolean;
  readonly receivedAt: string;
  readonly body: string;
  readonly replies: readonly MockReply[];
}

const MARIAMA = { id: 3, firstName: 'Mariama', lastName: 'Sarr' };

function message(
  id: number,
  fullName: string,
  subject: Subject,
  receivedAt: string,
  body: string,
  extra: Partial<MockMessage> = {},
): MockMessage {
  const email = `${fullName
    .toLowerCase()
    .normalize('NFD')
    .replace(/[^a-z ]/g, '')
    .replace(' ', '.')}@example.com`;
  return {
    id,
    fullName,
    email,
    phone: null,
    subject,
    language: 'fr',
    isRead: true,
    isArchived: false,
    receivedAt,
    body,
    replies: [],
    ...extra,
  };
}

export function demoMessages(): MockMessage[] {
  return [
    message(
      7,
      'Ousmane Ndao',
      'EVENT',
      '2026-12-10T10:42:00.000Z',
      'Bonjour,\nNous cherchons une salle pour un séminaire de deux jours en mars, pour 40 personnes, avec déjeuner. Pouvez-vous nous envoyer vos formules ?\nMerci,\nOusmane Ndao',
      { phone: '+221 77 000 00 11', isRead: false },
    ),
    message(
      6,
      'Laura Petit',
      'OTHER',
      '2026-12-09T18:05:00.000Z',
      "Bonjour, y a-t-il un parking à l'hôtel ? Nous arrivons en voiture de location.",
      { isRead: false },
    ),
    message(
      5,
      'Cheikh Mbaye',
      'RESTAURANT',
      '2026-12-06T12:10:00.000Z',
      "Le restaurant est-il ouvert aux personnes qui ne logent pas à l'hôtel ?",
      {
        phone: '+221 76 000 00 12',
        replies: [
          {
            id: 1,
            recipient: 'cheikh.mbaye@example.com',
            subject: 'Re : Le restaurant',
            body: 'Bonjour Cheikh,\n\nOui, le restaurant est ouvert à tous, midi et soir.\n\nBien cordialement,\nRysara',
            emailStatus: 'SENT',
            sentAt: '2026-12-06T15:30:00.000Z',
            sentBy: MARIAMA,
          },
        ],
      },
    ),
    message(
      4,
      'Sophie Laurent',
      'STAY',
      '2026-12-05T09:20:00.000Z',
      'Bonjour, est-il possible d’arriver tôt le matin ? Notre vol atterrit à 6 h.',
      {
        replies: [
          {
            id: 2,
            recipient: 'sophie.laurent@example.com',
            subject: 'Re : Un séjour',
            body: 'Bonjour Sophie,\n\nNous vous attendons dès 7 h.\n\nBien cordialement,\nRysara',
            emailStatus: 'FAILED',
            sentAt: '2026-12-05T11:00:00.000Z',
            sentBy: MARIAMA,
          },
        ],
      },
    ),
    message(
      3,
      'Anna Keller',
      'STAY',
      '2026-12-03T21:40:00.000Z',
      'Hello, do you offer airport transfers late at night? We land at 23:40.',
      { language: 'en' },
    ),
    message(
      2,
      'Babacar Sow',
      'EVENT',
      '2026-12-04T08:00:00.000Z',
      'Nous organisons un cocktail pour 60 personnes en décembre. Quelles sont vos formules ?',
      { phone: '+221 77 000 00 13' },
    ),
    message(
      1,
      'Fatou Diop',
      'RESTAURANT',
      '2026-11-28T17:00:00.000Z',
      'Bonjour, peut-on réserver une table pour un anniversaire samedi soir (8 personnes) ?',
      { isArchived: true },
    ),
  ];
}

function repliedAt(item: MockMessage): string | null {
  return item.replies.filter((reply) => reply.emailStatus === 'SENT').at(-1)?.sentAt ?? null;
}

function base(item: MockMessage) {
  return {
    id: item.id,
    fullName: item.fullName,
    email: item.email,
    phone: item.phone,
    subject: item.subject,
    subjectLabel: SUBJECT_LABELS[item.subject],
    language: item.language,
    isRead: item.isRead,
    isArchived: item.isArchived,
    receivedAt: item.receivedAt,
    repliedAt: repliedAt(item),
  };
}

function detail(item: MockMessage) {
  const last = item.replies.filter((reply) => reply.emailStatus === 'SENT').at(-1);
  return { ...base(item), body: item.body, repliedBy: last?.sentBy ?? null, replies: item.replies };
}

function listOf(messages: MockMessage[], params: URLSearchParams) {
  const archived = params.get('folder') === 'ARCHIVED';
  const q = (params.get('q') ?? '').toLowerCase();
  const filtered = messages.filter(
    (item) =>
      item.isArchived === archived &&
      (params.get('unread') !== 'true' || !item.isRead) &&
      (!params.get('subject') || item.subject === params.get('subject')) &&
      (!q || `${item.fullName} ${item.email} ${item.body}`.toLowerCase().includes(q)),
  );
  const page = Number(params.get('page') ?? 1);
  const perPage = Number(params.get('perPage') ?? 10);
  return {
    page,
    perPage,
    total: filtered.length,
    counts: {
      inbox: messages.filter((item) => !item.isArchived).length,
      archived: messages.filter((item) => item.isArchived).length,
      unread: messages.filter((item) => !item.isArchived && !item.isRead).length,
    },
    items: filtered.slice((page - 1) * perPage, page * perPage).map((item) => ({
      ...base(item),
      excerpt: item.body.replace(/\s+/g, ' ').slice(0, 90),
      replyCount: item.replies.length,
    })),
  };
}

function replyPreview(item: MockMessage) {
  const first = item.fullName.split(' ')[0];
  return item.language === 'en'
    ? {
        to: item.email,
        language: 'en',
        subject: `Re: ${item.subject === 'STAY' ? 'A stay' : 'Other'}`,
        body: `Dear ${first},\n\nThank you for your message.\n\n\n\nKind regards,\nRysara`,
      }
    : {
        to: item.email,
        language: 'fr',
        subject: `Re : ${SUBJECT_LABELS[item.subject]}`,
        body: `Bonjour ${first},\n\nMerci pour votre message.\n\n\n\nBien cordialement,\nRysara`,
      };
}

export async function mockMessages(
  page: Page,
  messages: MockMessage[] = demoMessages(),
): Promise<void> {
  await page.route(API_PATTERN, (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^.*\/api/, '');
    const method = request.method();
    if (method === 'GET' && path === '/admin/messages') {
      return json(route, 200, listOf(messages, url.searchParams));
    }
    const match = /^\/admin\/messages\/(\d+)(\/[a-z-]+)?$/.exec(path);
    const item = match ? messages.find(({ id }) => id === Number(match[1])) : undefined;
    if (match && method === 'GET') {
      if (!item) {
        return json(route, 404, {
          statusCode: 404,
          code: 'MESSAGE_NOT_FOUND',
          message: 'Message not found',
        });
      }
      if (match[2] === '/reply-preview') {
        return json(route, 200, replyPreview(item));
      }
      if (!match[2]) {
        return json(route, 200, detail({ ...item, isRead: true }));
      }
    }
    return route.fallback();
  });
}

/** Beaucoup de messages (fluidité) : la liste de démonstration répétée, identifiants uniques. */
export function manyMessages(count: number): MockMessage[] {
  const demo = demoMessages();
  return Array.from({ length: count }, (_, index) => {
    const model = demo[index % demo.length]!;
    return { ...model, id: count - index, isArchived: index % 10 === 9, isRead: index % 3 !== 0 };
  });
}

/** Textes très longs (balayage des largeurs) : nom, adresse, téléphone, mot sans espace. */
export function longMessages(): MockMessage[] {
  const [first, ...rest] = demoMessages();
  return [
    {
      ...first!,
      fullName: 'Anne-Sophie Ndèye Coumba Diop-Sall-Mbaye de La Tour',
      email: 'anne-sophie.ndeye-coumba.diop-sall-mbaye@tres-long-sous-domaine.example.com',
      phone: '+221 00 000 00 00 00 00 00',
      body: `${'x'.repeat(300)}\n${'Bonjour, '.repeat(80)}`,
      // 3 réponses : les 2 plus anciennes (noms et textes très longs) se replient sur une ligne.
      replies: [
        {
          id: 7,
          recipient: 'anne-sophie.ndeye-coumba.diop-sall-mbaye@tres-long-sous-domaine.example.com',
          subject: `Re : ${'v'.repeat(120)}`,
          body: `${'Bonjour, '.repeat(30)}\n${'u'.repeat(200)}`,
          emailStatus: 'SENT',
          sentAt: '2026-12-08T09:00:00.000Z',
          sentBy: { id: 3, firstName: 'Marie-Charlotte-Évangéline', lastName: 'de La Tour-Ndiaye' },
        },
        {
          id: 8,
          recipient: 'anne-sophie.ndeye-coumba.diop-sall-mbaye@tres-long-sous-domaine.example.com',
          subject: 'Re : séminaire',
          body: 't'.repeat(300),
          emailStatus: 'SENT',
          sentAt: '2026-12-09T09:00:00.000Z',
          sentBy: null,
        },
        {
          id: 9,
          recipient: 'anne-sophie.ndeye-coumba.diop-sall-mbaye@tres-long-sous-domaine.example.com',
          subject: `Re : ${'y'.repeat(180)}`,
          body: 'z'.repeat(400),
          emailStatus: 'PENDING',
          sentAt: '2026-12-10T12:00:00.000Z',
          sentBy: { id: 3, firstName: 'Marie-Charlotte-Évangéline', lastName: 'de La Tour-Ndiaye' },
        },
      ],
    },
    ...rest,
  ];
}
