import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ApiError } from '../http/api-error';
import { MessagesApi } from './messages-api';

describe('MessagesApi', () => {
  let api: MessagesApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(MessagesApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it.each([
    ['get', () => api.get(12), 'GET', '/admin/messages/12', null],
    ['preview', () => api.replyPreview(12), 'GET', '/admin/messages/12/reply-preview', null],
    [
      'reply',
      () => api.reply(12, { subject: 'Re : Un séjour', body: 'Texte' }),
      'POST',
      '/admin/messages/12/reply',
      { subject: 'Re : Un séjour', body: 'Texte' },
    ],
    ['unread', () => api.markUnread(12), 'POST', '/admin/messages/12/unread', {}],
    ['archive', () => api.archive(12), 'POST', '/admin/messages/12/archive', {}],
    ['unarchive', () => api.unarchive(12), 'POST', '/admin/messages/12/unarchive', {}],
    ['remove', () => api.remove(12), 'DELETE', '/admin/messages/12', null],
  ] as const)('%s calls %s %s', async (_name, call, method, url, body) => {
    const result = call();
    const request = http.expectOne(url);
    expect(request.request.method).toBe(method);
    expect(request.request.body).toEqual(body);
    request.flush({});
    await result;
  });

  it('sends only the filters that are set', async () => {
    const result = api.list({ folder: 'ARCHIVED', unread: true, q: '', page: 2, perPage: 25 });
    const request = http.expectOne((req) => req.url === '/admin/messages');
    expect(request.request.params.toString()).toBe('folder=ARCHIVED&unread=true&page=2&perPage=25');
    request.flush({ page: 2, perPage: 25, total: 0, counts: {}, items: [] });
    await result;
  });

  it('rejects with the API error (delete of a message still in the inbox)', async () => {
    const result = api.remove(12);
    http
      .expectOne('/admin/messages/12')
      .flush(
        { statusCode: 409, code: 'MESSAGE_NOT_ARCHIVED', message: 'Not archived' },
        { status: 409, statusText: 'Conflict' },
      );
    const error = await result.catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).message).toBe('Archivez ce message avant de le supprimer.');
  });
});
