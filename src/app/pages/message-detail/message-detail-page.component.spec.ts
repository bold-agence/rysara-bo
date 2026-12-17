import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { SessionService } from '../../core/auth/session.service';
import { ApiError } from '../../core/http/api-error';
import { MessageListStateService } from '../../core/messages/message-list-state.service';
import { MessagesApi } from '../../core/messages/messages-api';
import { MessageDetail } from '../../core/messages/messages.model';
import { BadgesService } from '../../core/navigation/badges.service';
import { ToastService } from '../../core/ui/toast.service';
import {
  TEMPLATE_BODY,
  fakeMessagesApi,
  testMessage,
  testReplyPreview,
} from '../../testing/messages-fakes';
import { fakeBadges, fakeReservationSession } from '../../testing/reservations-fakes';
import { polyfillDialog } from '../../testing/users-fakes';
import { MessageDetailPageComponent } from './message-detail-page.component';

@Component({ template: 'Liste' })
class ListStubComponent {}

describe('MessageDetailPageComponent', () => {
  let api: ReturnType<typeof fakeMessagesApi>;
  let badges: ReturnType<typeof fakeBadges>;

  beforeAll(() => polyfillDialog());

  beforeEach(() => {
    api = fakeMessagesApi();
    badges = fakeBadges();
  });

  async function render(
    message: MessageDetail | ApiError = testMessage(),
    url = '/messages/12',
    permissions = ['messages.read', 'messages.reply'],
    remembered?: Parameters<MessageListStateService['remember']>[0],
  ) {
    if (message instanceof ApiError) {
      api.get.mockRejectedValue(message);
    } else {
      api.get.mockResolvedValue(message);
    }
    TestBed.configureTestingModule({
      providers: [
        provideRouter(
          [
            { path: 'messages', component: ListStubComponent },
            { path: 'messages/:id', component: MessageDetailPageComponent },
          ],
          withComponentInputBinding(),
        ),
        { provide: MessagesApi, useValue: api },
        { provide: SessionService, useValue: fakeReservationSession(permissions) },
        { provide: BadgesService, useValue: badges },
      ],
    });
    if (remembered) {
      TestBed.inject(MessageListStateService).remember(remembered);
    }
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url);
    const settle = async () => {
      await harness.fixture.whenStable();
      await harness.fixture.whenStable();
    };
    await settle();
    const host = () => harness.routeNativeElement as HTMLElement;
    const button = (label: string) => {
      const found = [...host().querySelectorAll<HTMLButtonElement>('button')].find(
        (item) => item.textContent?.trim() === label,
      );
      if (!found) throw new Error(`Missing button ${label}`);
      return found;
    };
    const hasButton = (label: string) =>
      [...host().querySelectorAll('button')].some((item) => item.textContent?.trim() === label);
    const dialog = () => host().querySelector<HTMLDialogElement>('dialog[open]');
    const submit = async () => {
      dialog()?.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
      await settle();
      await settle();
    };
    const type = async (id: string, value: string) => {
      const field = host().querySelector<HTMLInputElement | HTMLTextAreaElement>(`#${id}`)!;
      field.value = value;
      field.dispatchEvent(new Event('input'));
      await settle();
    };
    const toast = vi.spyOn(TestBed.inject(ToastService), 'show');
    const router = TestBed.inject(Router);
    return { harness, host, button, hasButton, dialog, submit, type, settle, toast, router };
  }

  it('opens the message of an e-mail link, marked read, with the reply template', async () => {
    const { host } = await render();
    expect(api.get).toHaveBeenCalledWith(12);
    expect(badges.load).toHaveBeenCalled();
    expect(host().querySelector('.letter__name')?.textContent).toBe('Aminata Diop');
    expect(host().querySelector('.letter .lbl')?.textContent).toContain(
      'Un séminaire ou un événement · ',
    );
    const links = [...host().querySelectorAll<HTMLAnchorElement>('.letter__link')].map((link) =>
      link.getAttribute('href'),
    );
    expect(links).toEqual(['mailto:aminata.diop@example.com', 'tel:+221700000000']);
    expect(host().querySelector('.letter__body')?.textContent).toContain('40 personnes');
    expect(api.replyPreview).toHaveBeenCalledWith(12);
    expect(host().querySelector('#answer-title')?.textContent).toBe('Répondre');
    expect(host().querySelector('.answer__to')?.textContent).toBe('À : aminata.diop@example.com');
    expect(host().querySelector<HTMLInputElement>('#reply-subject')?.value).toBe(
      'Re : Un séminaire ou un événement',
    );
    expect(host().querySelector<HTMLTextAreaElement>('#reply-body')?.value).toBe(TEMPLATE_BODY);
    expect(host().textContent).not.toContain('Ouvrir dans ma messagerie');
  });

  it('says when the message does not exist', async () => {
    const missing = await render(new ApiError(404, 'MESSAGE_NOT_FOUND'));
    expect(missing.host().querySelector('h1')?.textContent).toContain('Message introuvable');
    TestBed.resetTestingModule();
    const invalid = await render(testMessage(), '/messages/abc');
    expect(api.get).toHaveBeenCalledTimes(1);
    expect(invalid.host().querySelector('h1')?.textContent).toContain('Message introuvable');
  });

  it('refuses the unchanged template under the field, then shows the exact e-mail before sending', async () => {
    const { host, button, dialog, submit, type, toast } = await render();
    button('Envoyer la réponse').click();
    await vi.waitFor(() => expect(document.activeElement?.id).toBe('reply-body'));
    expect(dialog()).toBeNull();
    expect(host().querySelector('#reply-body-error')?.textContent).toBe(
      "Écrivez votre réponse avant de l'envoyer.",
    );
    expect(host().querySelector('#reply-body')?.getAttribute('aria-invalid')).toBe('true');

    await type('reply-body', 'Bonjour Aminata,\n\nOui, la salle est libre.\n\nBien cordialement,');
    expect(host().querySelector('#reply-body-error')).toBeNull();
    await type('reply-subject', '  Votre séminaire  ');
    button('Envoyer la réponse').click();
    await vi.waitFor(() => expect(dialog()).not.toBeNull());
    const text = dialog()?.textContent ?? '';
    expect(text).toContain("Aperçu de l'e-mail");
    expect(text).toContain('aminata.diop@example.com');
    expect(dialog()?.querySelectorAll('dd')[1]?.textContent).toBe('Votre séminaire');
    expect(dialog()?.querySelector('.mail__text')?.textContent).toContain('la salle est libre');

    api.reply.mockResolvedValue({
      ...testMessage({ repliedAt: '2026-12-10T12:00:00.000Z' }),
      replies: [
        {
          id: 1,
          recipient: 'aminata.diop@example.com',
          subject: 'Votre séminaire',
          body: 'Oui, la salle est libre.',
          emailStatus: 'SENT',
          sentAt: '2026-12-10T12:00:00.000Z',
          sentBy: { id: 2, firstName: 'Awa', lastName: 'Ndiaye' },
        },
      ],
      emailSent: true,
    });
    await submit();
    expect(api.reply).toHaveBeenCalledWith(12, {
      subject: 'Votre séminaire',
      body: 'Bonjour Aminata,\n\nOui, la salle est libre.\n\nBien cordialement,',
    });
    expect(toast).toHaveBeenCalledWith('Réponse envoyée à Aminata Diop');
    expect(dialog()).toBeNull();
    expect(host().querySelector('#answer-title')?.textContent).toBe('Répondre à nouveau');
    expect(host().querySelector('.reply__head')?.textContent).toContain('Réponse de Awa Ndiaye');
    expect(host().querySelector<HTMLTextAreaElement>('#reply-body')?.value).toBe(TEMPLATE_BODY);
  });

  it('keeps the draft and warns when the e-mail did not leave', async () => {
    const { host, button, submit, type, dialog } = await render();
    await type('reply-body', 'Oui.');
    button('Envoyer la réponse').click();
    await vi.waitFor(() => expect(dialog()).not.toBeNull());
    api.reply.mockResolvedValue({
      ...testMessage(),
      replies: [
        {
          id: 1,
          recipient: 'aminata.diop@example.com',
          subject: 'Re : Un séminaire ou un événement',
          body: 'Oui.',
          emailStatus: 'FAILED',
          sentAt: '2026-12-10T12:00:00.000Z',
          sentBy: null,
        },
      ],
      emailSent: false,
    });
    await submit();
    expect(host().querySelector('.banner--notice')?.textContent).toContain(
      "l'e-mail n'est pas parti",
    );
    expect(host().querySelector('.reply__status')?.textContent).toBe("Échec d'envoi");
    expect(host().querySelector('.reply__head')?.textContent).toContain('Compte supprimé');
    expect(host().querySelector<HTMLTextAreaElement>('#reply-body')?.value).toBe('Oui.');
  });

  it('puts the API refusal under its field, and keeps the window open to retry otherwise', async () => {
    const { host, button, submit, type, dialog } = await render();
    await type('reply-body', 'Oui.');
    button('Envoyer la réponse').click();
    await vi.waitFor(() => expect(dialog()).not.toBeNull());
    api.reply.mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR'));
    await submit();
    expect(dialog()?.querySelector('[role="alert"]')?.textContent).toContain(
      'Le serveur ne répond pas',
    );
    api.reply.mockRejectedValueOnce(
      new ApiError(400, 'VALIDATION_FAILED', { subject: 'INVALID_VALUE' }),
    );
    await submit();
    expect(dialog()).toBeNull();
    expect(host().querySelector('#reply-subject-error')?.textContent).toBe(
      "L'objet doit tenir sur une seule ligne.",
    );
  });

  it('warns that an archived message goes back to the inbox, then restores it before replying', async () => {
    const archived = testMessage({ isArchived: true });
    const { host, button, dialog, submit, type, toast } = await render(archived);
    await type('reply-body', 'Oui.');
    button('Envoyer la réponse').click();
    await vi.waitFor(() => expect(dialog()).not.toBeNull());
    expect(
      dialog()?.querySelector('.dialog__warning')?.textContent?.replace(/\s+/g, ' ').trim(),
    ).toBe(
      'Ce message est archivé. En envoyant cette réponse, il reviendra dans la boîte de réception.',
    );
    api.unarchive.mockResolvedValue(testMessage({ isArchived: false }));
    api.reply.mockResolvedValue({ ...testMessage({ isArchived: false }), emailSent: true });
    badges.load.mockClear();
    await submit();
    expect(api.unarchive).toHaveBeenCalledWith(12);
    expect(api.reply).toHaveBeenCalledWith(12, expect.objectContaining({ body: 'Oui.' }));
    // Remis dans la boîte d'abord, réponse ensuite.
    expect(api.unarchive.mock.invocationCallOrder[0]).toBeLessThan(
      api.reply.mock.invocationCallOrder[0] ?? 0,
    );
    expect(badges.load).toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(
      'Réponse envoyée à Aminata Diop · message remis dans la boîte de réception',
    );
    expect(dialog()).toBeNull();
    // Plus archivé : « Archiver » revient.
    expect(host().textContent).toContain('Archiver');
    expect(host().textContent).not.toContain('Remettre dans la boîte');
  });

  it('does not restore it twice when the reply must be tried again', async () => {
    const { button, dialog, submit, type } = await render(testMessage({ isArchived: true }));
    await type('reply-body', 'Oui.');
    button('Envoyer la réponse').click();
    await vi.waitFor(() => expect(dialog()).not.toBeNull());
    api.unarchive.mockResolvedValue(testMessage({ isArchived: false }));
    api.reply.mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR'));
    await submit();
    // Déjà sorti des archives : fenêtre ouverte, sans l'avertissement.
    expect(dialog()?.querySelector('[role="alert"]')).not.toBeNull();
    expect(dialog()?.querySelector('.dialog__warning')).toBeNull();
    api.reply.mockResolvedValue({ ...testMessage({ isArchived: false }), emailSent: true });
    await submit();
    expect(api.unarchive).toHaveBeenCalledTimes(1);
    expect(api.reply).toHaveBeenCalledTimes(2);
    expect(dialog()).toBeNull();
  });

  it('keeps an archived message archived when it cannot be restored', async () => {
    const { button, dialog, submit, type } = await render(testMessage({ isArchived: true }));
    await type('reply-body', 'Oui.');
    button('Envoyer la réponse').click();
    await vi.waitFor(() => expect(dialog()).not.toBeNull());
    api.unarchive.mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR'));
    await submit();
    expect(api.reply).not.toHaveBeenCalled();
    expect(dialog()?.querySelector('[role="alert"]')).not.toBeNull();
    expect(dialog()?.querySelector('.dialog__warning')).not.toBeNull();
  });

  it('sends the reply of an inbox message without the archive warning', async () => {
    const { button, dialog, submit, type } = await render();
    await type('reply-body', 'Oui.');
    button('Envoyer la réponse').click();
    await vi.waitFor(() => expect(dialog()).not.toBeNull());
    expect(dialog()?.querySelector('.dialog__warning')).toBeNull();
    api.reply.mockResolvedValue({ ...testMessage(), emailSent: true });
    await submit();
    expect(api.unarchive).not.toHaveBeenCalled();
    expect(api.reply).toHaveBeenCalledTimes(1);
  });

  it('marks unread or archives, then goes back to the same list', async () => {
    const { button, toast, router, settle } = await render(testMessage(), undefined, undefined, {
      ids: [11, 12, 13],
      archived: false,
      params: { q: 'diop' },
    });
    api.archive.mockResolvedValue(testMessage({ isArchived: true }));
    button('Archiver').click();
    await settle();
    expect(api.archive).toHaveBeenCalledWith(12);
    expect(toast).toHaveBeenCalledWith('Message archivé · à retrouver dans « Archivés »');
    expect(router.url).toBe('/messages?q=diop');
    expect(TestBed.inject(MessageListStateService).last()?.ids).toEqual([11, 13]);
  });

  it('marks a message unread', async () => {
    const { button, toast, router, settle } = await render();
    api.markUnread.mockResolvedValue(testMessage({ isRead: false }));
    button('Marquer non lu').click();
    await settle();
    expect(api.markUnread).toHaveBeenCalledWith(12);
    expect(toast).toHaveBeenCalledWith('Message marqué comme non lu');
    expect(router.url).toBe('/messages');
  });

  it('deletes only an archived message, after confirmation', async () => {
    const inbox = await render();
    expect(inbox.hasButton('Supprimer')).toBe(false);
    expect(inbox.host().querySelector('.letter__hint')?.textContent).toContain('archivez-le');
    TestBed.resetTestingModule();

    const archived = testMessage({
      isArchived: true,
      replies: [
        {
          id: 1,
          recipient: 'aminata.diop@example.com',
          subject: 'Re',
          body: 'Oui.',
          emailStatus: 'SENT',
          sentAt: '2026-12-10T12:00:00.000Z',
          sentBy: null,
        },
      ],
    });
    const { button, dialog, submit, toast, router, host } = await render(archived);
    expect(host().querySelector('.topbar a.lnk')?.textContent).toContain('Messages archivés');
    expect(host().querySelector('.topbar a.lnk')?.getAttribute('href')).toBe(
      '/messages?folder=archived',
    );
    button('Supprimer').click();
    await vi.waitFor(() => expect(dialog()).not.toBeNull());
    expect(dialog()?.textContent).toContain(
      'Le message et sa réponse sont effacés définitivement.',
    );
    expect(document.activeElement?.textContent?.trim()).toBe('Annuler');
    await submit();
    expect(api.remove).toHaveBeenCalledWith(12);
    expect(toast).toHaveBeenCalledWith('Message supprimé');
    expect(router.url).toBe('/messages?folder=archived');
  });

  it('is read-only with messages.read alone', async () => {
    const { host, hasButton } = await render(testMessage(), undefined, ['messages.read']);
    expect(api.replyPreview).not.toHaveBeenCalled();
    expect(host().querySelector('#reply-body')).toBeNull();
    expect(host().textContent).toContain('Lecture seule');
    expect(hasButton('Marquer non lu')).toBe(true);
    expect(hasButton('Archiver')).toBe(true);
    expect(host().querySelector('.letter__hint')).toBeNull();
  });

  it('steps through the last list, and says when the client wrote in English', async () => {
    api.replyPreview.mockResolvedValue(
      testReplyPreview({ language: 'en', subject: 'Re: A meeting or an event' }),
    );
    const { host } = await render(testMessage({ language: 'en' }), undefined, undefined, {
      ids: [11, 12, 13],
      archived: false,
      params: {},
    });
    expect(host().querySelector('[aria-label="Message précédent"]')?.getAttribute('href')).toBe(
      '/messages/11',
    );
    expect(host().querySelector('[aria-label="Message suivant"]')?.getAttribute('href')).toBe(
      '/messages/13',
    );
    expect(host().querySelector('.answer__note')?.textContent).toContain('écrit en anglais');
  });

  it('keeps the message shown while the next one loads (no blank page)', async () => {
    const { host, harness, settle } = await render();
    let resolve: (message: MessageDetail) => void = () => undefined;
    api.get.mockReturnValue(new Promise((done) => (resolve = done)));
    void harness.navigateByUrl('/messages/13');
    await settle();
    expect(host().textContent).not.toContain('Chargement du message');
    expect(host().querySelector('.letter__name')?.textContent).toBe('Aminata Diop');
    resolve(testMessage({ id: 13, fullName: 'Moussa Ba' }));
    await settle();
    await settle();
    expect(host().querySelector('.letter__name')?.textContent).toBe('Moussa Ba');
    expect(api.replyPreview).toHaveBeenLastCalledWith(13);
  });

  describe('reply history', () => {
    const replyOf = (
      id: number,
      emailStatus: 'SENT' | 'FAILED' = 'SENT',
    ): MessageDetail['replies'][number] => ({
      id,
      recipient: 'aminata.diop@example.com',
      subject: `Objet ${id}`,
      body: `Texte de la réponse ${id}`,
      emailStatus,
      sentAt: `2026-12-0${id}T12:00:00.000Z`,
      sentBy: { id: 2, firstName: 'Awa', lastName: 'Ndiaye' },
    });
    const withReplies = (...replies: MessageDetail['replies']) =>
      testMessage({ repliedAt: '2026-12-09T12:00:00.000Z', replies });

    it('folds the older replies on one line, the client message and the last reply stay open', async () => {
      const { host, hasButton } = await render(withReplies(replyOf(1), replyOf(2), replyOf(3)));
      expect(host().querySelector('.letter__body')?.textContent).toBe(testMessage().body);
      const toggles = [...host().querySelectorAll<HTMLButtonElement>('button.reply__toggle')];
      expect(toggles).toHaveLength(2);
      for (const toggle of toggles) {
        expect(toggle.type).toBe('button');
        expect(toggle.getAttribute('aria-expanded')).toBe('false');
      }
      expect(toggles[0]?.querySelector('.lbl')?.textContent).toMatch(
        /^Réponse de Awa Ndiaye · 1 déc\. 2026 à .+$/,
      );
      // Le début du texte, en texte normal (hors des majuscules espacées de l'en-tête).
      const excerpt = toggles[0]?.querySelector('.reply__excerpt');
      expect(excerpt?.textContent?.trim()).toBe('· Texte de la réponse 1');
      expect(excerpt?.closest('.lbl')).toBeNull();
      const contents = host().querySelectorAll('.reply__content');
      expect(contents).toHaveLength(1);
      expect(contents[0]?.textContent).toContain('Texte de la réponse 3');
      expect(hasButton('Tout déplier')).toBe(true);
    });

    it('opens a folded reply on click and folds it again', async () => {
      const { host, settle } = await render(withReplies(replyOf(1), replyOf(2)));
      const toggle = host().querySelector<HTMLButtonElement>('button.reply__toggle')!;
      toggle.click();
      await settle();
      expect(toggle.getAttribute('aria-expanded')).toBe('true');
      expect(toggle.getAttribute('aria-controls')).toBe('reply-1');
      expect(toggle.querySelector('.reply__excerpt')).toBeNull();
      expect(host().querySelector('#reply-1')?.textContent).toContain('Texte de la réponse 1');
      toggle.click();
      await settle();
      expect(toggle.getAttribute('aria-expanded')).toBe('false');
      expect(host().querySelector('#reply-1')).toBeNull();
    });

    it('unfolds and folds everything at once', async () => {
      const { host, button, hasButton, settle } = await render(
        withReplies(replyOf(1), replyOf(2), replyOf(3)),
      );
      button('Tout déplier').click();
      await settle();
      expect(host().querySelectorAll('.reply__content')).toHaveLength(3);
      expect(hasButton('Tout replier')).toBe(true);
      button('Tout replier').click();
      await settle();
      expect(host().querySelectorAll('.reply__content')).toHaveLength(1);
      expect(hasButton('Tout déplier')).toBe(true);
    });

    it('never folds a reply whose e-mail failed', async () => {
      const { host, button, settle } = await render(
        withReplies(replyOf(1), replyOf(2, 'FAILED'), replyOf(3)),
      );
      const failed = host().querySelector('#reply-2');
      expect(failed?.textContent).toContain('Texte de la réponse 2');
      expect(host().querySelectorAll('button.reply__toggle')).toHaveLength(1);
      expect(host().textContent).toContain("Échec d'envoi");
      button('Tout déplier').click();
      await settle();
      button('Tout replier').click();
      await settle();
      expect(host().querySelector('#reply-2')).not.toBeNull();
    });

    it('folds nothing with a single reply', async () => {
      const { host, hasButton } = await render(withReplies(replyOf(1)));
      expect(host().querySelector('button.reply__toggle')).toBeNull();
      expect(hasButton('Tout déplier')).toBe(false);
      expect(host().querySelector('.reply__content')?.textContent).toContain(
        'Texte de la réponse 1',
      );
    });
  });
});
