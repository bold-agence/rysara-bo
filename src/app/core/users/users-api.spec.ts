import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ApiError } from '../http/api-error';
import { UsersApi } from './users-api';

describe('UsersApi', () => {
  let api: UsersApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(UsersApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it.each([
    ['list', () => api.list(), 'GET', '/admin/users', null],
    ['get', () => api.get(7), 'GET', '/admin/users/7', null],
    ['resend', () => api.resendInvitation(7), 'POST', '/admin/users/7/resend-invitation', null],
    ['disable', () => api.disable(7), 'POST', '/admin/users/7/disable', null],
    ['enable', () => api.enable(7), 'POST', '/admin/users/7/enable', null],
    ['remove', () => api.remove(7), 'DELETE', '/admin/users/7', null],
    ['catalogue', () => api.permissions(), 'GET', '/admin/permissions', null],
    [
      'permissions',
      () => api.updatePermissions(7, ['messages.read']),
      'PUT',
      '/admin/users/7/permissions',
      { permissions: ['messages.read'] },
    ],
    [
      'transfer',
      () => api.transferSuperadmin(7, 'mot-de-passe-de-test'),
      'POST',
      '/admin/users/7/transfer-superadmin',
      { currentPassword: 'mot-de-passe-de-test' },
    ],
  ] as const)('%s → %s %s', async (_name, call, method, url, body) => {
    const done = call();
    const request = http.expectOne(url);
    expect(request.request.method).toBe(method);
    expect(request.request.body).toEqual(body);
    request.flush(method === 'DELETE' ? null : {});
    await done;
  });

  it('sends the invitation as the API expects it', async () => {
    const done = api.invite({
      firstName: 'Fatou',
      lastName: 'Ba',
      email: 'fatou.ba@example.com',
      permissions: ['messages.read'],
    });
    const request = http.expectOne('/admin/users/invitations');
    expect(request.request.body).toEqual({
      firstName: 'Fatou',
      lastName: 'Ba',
      email: 'fatou.ba@example.com',
      permissions: ['messages.read'],
    });
    request.flush({});
    await done;
  });

  it('rejects an ApiError with the code of the API', async () => {
    const done = api.updatePermissions(7, ['users.manage']);
    http
      .expectOne('/admin/users/7/permissions')
      .flush(
        { statusCode: 403, code: 'CANNOT_GRANT_PERMISSION', message: 'Cannot grant' },
        { status: 403, statusText: 'Forbidden' },
      );
    await expect(done).rejects.toMatchObject({
      code: 'CANNOT_GRANT_PERMISSION',
      message: 'Vous ne pouvez pas donner une permission que vous n’avez pas.',
    });
    await expect(done).rejects.toBeInstanceOf(ApiError);
  });
});
