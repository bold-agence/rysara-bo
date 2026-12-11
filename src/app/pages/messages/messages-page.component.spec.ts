import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { ApiError } from '../../core/http/api-error';
import { MessageListStateService } from '../../core/messages/message-list-state.service';
import { MessagesApi } from '../../core/messages/messages-api';
import { fakeMessagesApi, testMessageItem, testMessageList } from '../../testing/messages-fakes';
import { MessagesPageComponent } from './messages-page.component';

@Component({ template: 'Message' })
class DetailStubComponent {}

describe('MessagesPageComponent', () => {
  let api: ReturnType<typeof fakeMessagesApi>;

  beforeEach(() => {
    api = fakeMessagesApi();
    api.list.mockResolvedValue(
      testMessageList([
        testMessageItem(),
        testMessageItem({
          id: 13,
          fullName: 'Moussa Ba',
          email: 'moussa.ba@example.com',
          subject: 'OTHER',
          subjectLabel: 'Autre',
          isRead: true,
          repliedAt: '2026-12-08T12:00:00.000Z',
          replyCount: 1,
        }),
      ]),
    );
  });

  async function render(url = '/messages') {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'messages', component: MessagesPageComponent },
          { path: 'messages/:id', component: DetailStubComponent },
        ]),
        { provide: MessagesApi, useValue: api },
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url);
    await harness.fixture.whenStable();
    const host = harness.routeNativeElement as HTMLElement;
    const router = TestBed.inject(Router);
    const settle = async () => {
      await harness.fixture.whenStable();
      await harness.fixture.whenStable();
    };
    return { harness, host, router, settle };
  }

  it('lists the inbox like the template', async () => {
    const { host } = await render();
    expect(api.list).toHaveBeenCalledWith(
      expect.objectContaining({ folder: 'INBOX', page: 1, perPage: 25 }),
    );
    expect(host.querySelector('ry-page-header')?.textContent).toContain('2 non lus');
    const rows = [...host.querySelectorAll<HTMLAnchorElement>('a.message')];
    expect(rows.map((row) => row.getAttribute('href'))).toEqual(['/messages/12', '/messages/13']);
    expect(rows[0]?.classList).toContain('is-unread');
    expect(rows[0]?.textContent?.replace(/\s+/g, ' ')).toContain('Non lu : Aminata Diop');
    expect(rows[0]?.textContent).toContain('Un séminaire ou un événement');
    expect(rows[0]?.querySelector('.message__replied')).toBeNull();
    expect(rows[1]?.classList).not.toContain('is-unread');
    expect(rows[1]?.querySelector('.message__replied')?.textContent).toBe('Répondu');
    const tabs = [...host.querySelectorAll('[role="tab"]')].map((tab) =>
      tab.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(tabs).toEqual(['Boîte de réception 3', 'Archivés 1']);
    expect(TestBed.inject(MessageListStateService).last()).toEqual({
      ids: [12, 13],
      archived: false,
      params: {},
    });
  });

  it('keeps folder and filters in the address', async () => {
    const { host, router, settle } = await render('/messages?unread=1&subject=STAY&q=diop');
    expect(api.list).toHaveBeenLastCalledWith(
      expect.objectContaining({ folder: 'INBOX', unread: true, subject: 'STAY', q: 'diop' }),
    );
    expect(host.querySelector<HTMLInputElement>('#filter-unread')?.checked).toBe(true);
    expect(host.querySelector('.filters__results')?.textContent).toBe('2 résultats');
    host.querySelectorAll<HTMLButtonElement>('[role="tab"]')[1]?.click();
    await settle();
    expect(router.url).toBe('/messages?folder=archived&unread=1&subject=STAY&q=diop');
    const subject = host.querySelector<HTMLSelectElement>('#filter-subject')!;
    subject.value = 'RESTAURANT';
    subject.dispatchEvent(new Event('change'));
    await settle();
    expect(api.list).toHaveBeenLastCalledWith(
      expect.objectContaining({ folder: 'ARCHIVED', subject: 'RESTAURANT', page: 1 }),
    );
    [...host.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => button.textContent?.trim() === 'Effacer les filtres')
      ?.click();
    await settle();
    expect(router.url).toBe('/messages?folder=archived');
  });

  it('searches 400 ms after the last letter', async () => {
    const { host, router } = await render();
    const input = host.querySelector<HTMLInputElement>('#filter-q')!;
    input.value = 'Ba';
    input.dispatchEvent(new Event('input'));
    expect(router.url).toBe('/messages');
    await vi.waitFor(() => expect(router.url).toBe('/messages?q=Ba'));
  });

  it('says why the list is empty', async () => {
    api.list.mockResolvedValue(
      testMessageList([], { counts: { inbox: 0, archived: 0, unread: 0 } }),
    );
    const inbox = await render();
    expect(inbox.host.querySelector('.messages__empty')?.textContent).toContain(
      'Les messages du formulaire de contact du site arrivent ici.',
    );
    expect(inbox.host.querySelector('ry-page-header')?.textContent).toContain('Tout est lu');
    TestBed.resetTestingModule();
    const archived = await render('/messages?folder=archived');
    expect(archived.host.querySelector('.messages__empty')?.textContent).toBe(
      'Aucun message archivé.',
    );
    TestBed.resetTestingModule();
    const filtered = await render('/messages?q=zz');
    expect(filtered.host.querySelector('.messages__empty')?.textContent).toBe(
      'Aucun message ne correspond à ces filtres.',
    );
  });

  it('shows the error and retries', async () => {
    api.list.mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR'));
    const { host, settle } = await render();
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('Le serveur ne répond pas');
    [...host.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => button.textContent?.trim() === 'Réessayer')
      ?.click();
    await settle();
    expect(host.querySelectorAll('a.message')).toHaveLength(2);
  });
});
