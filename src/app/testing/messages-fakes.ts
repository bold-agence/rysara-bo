import { MessagesApi } from '../core/messages/messages-api';
import {
  MessageDetail,
  MessageList,
  MessageListItem,
  ReplyPreview,
} from '../core/messages/messages.model';

/** Ligne de liste (données inventées, @example.com). */
export function testMessageItem(overrides: Partial<MessageListItem> = {}): MessageListItem {
  return {
    id: 12,
    fullName: 'Aminata Diop',
    email: 'aminata.diop@example.com',
    phone: '+221 70 000 00 00',
    subject: 'EVENT',
    subjectLabel: 'Un séminaire ou un événement',
    language: 'fr',
    isRead: false,
    isArchived: false,
    receivedAt: '2026-12-08T10:42:00.000Z',
    repliedAt: null,
    excerpt: 'Bonjour, nous cherchons une salle pour 40 personnes.',
    replyCount: 0,
    ...overrides,
  };
}

export function testMessageList(
  items: MessageListItem[] = [testMessageItem()],
  overrides: Partial<MessageList> = {},
): MessageList {
  return {
    page: 1,
    perPage: 25,
    total: items.length,
    counts: { inbox: 3, archived: 1, unread: 2 },
    items,
    ...overrides,
  };
}

/** Message ouvert (déjà marqué lu par l'API). */
export function testMessage(overrides: Partial<MessageDetail> = {}): MessageDetail {
  return {
    id: 12,
    fullName: 'Aminata Diop',
    email: 'aminata.diop@example.com',
    phone: '+221 70 000 00 00',
    subject: 'EVENT',
    subjectLabel: 'Un séminaire ou un événement',
    language: 'fr',
    isRead: true,
    isArchived: false,
    receivedAt: '2026-12-08T10:42:00.000Z',
    repliedAt: null,
    body: 'Bonjour,\nNous cherchons une salle pour 40 personnes.',
    repliedBy: null,
    replies: [],
    ...overrides,
  };
}

export const TEMPLATE_BODY = 'Bonjour Aminata,\n\n\n\nBien cordialement,\nRysara';

export function testReplyPreview(overrides: Partial<ReplyPreview> = {}): ReplyPreview {
  return {
    to: 'aminata.diop@example.com',
    language: 'fr',
    subject: 'Re : Un séminaire ou un événement',
    body: TEMPLATE_BODY,
    ...overrides,
  };
}

export function fakeMessagesApi() {
  return {
    list: vi.fn<MessagesApi['list']>(),
    get: vi.fn<MessagesApi['get']>(),
    replyPreview: vi.fn<MessagesApi['replyPreview']>().mockResolvedValue(testReplyPreview()),
    reply: vi.fn<MessagesApi['reply']>(),
    markUnread: vi.fn<MessagesApi['markUnread']>(),
    archive: vi.fn<MessagesApi['archive']>(),
    unarchive: vi.fn<MessagesApi['unarchive']>(),
    remove: vi.fn<MessagesApi['remove']>().mockResolvedValue(undefined),
  };
}
