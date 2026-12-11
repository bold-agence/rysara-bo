import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { testDriver, testTransfer } from '../../testing/extras-fakes';
import { ApiError } from '../http/api-error';
import { ExtrasApi } from './extras-api';

describe('ExtrasApi', () => {
  let api: ExtrasApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(ExtrasApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('reads the list', async () => {
    const list = api.list();
    http.expectOne({ method: 'GET', url: '/admin/extras' }).flush([testTransfer(), testDriver()]);
    expect(await list).toHaveLength(2);
  });

  it('sends each change to its route', async () => {
    const create = {
      nameFr: 'Transfert',
      nameEn: 'Transfer',
      descriptionFr: 'Aller simple',
      descriptionEn: 'One way',
      billing: 'FLAT' as const,
      onRequest: false,
      price: 35000,
    };
    const calls: [Promise<unknown>, string, string, unknown, object | null][] = [
      [api.create(create), 'POST', '/admin/extras', create, testTransfer()],
      [
        api.update(1, { nameEn: 'Shuttle' }),
        'PATCH',
        '/admin/extras/1',
        { nameEn: 'Shuttle' },
        testTransfer(),
      ],
      [
        api.setVisibility(2, true),
        'PATCH',
        '/admin/extras/2/visibility',
        { isPublished: true },
        testDriver(),
      ],
      [
        api.reorder([2, 1]),
        'PUT',
        '/admin/extras/order',
        { ids: [2, 1] },
        [testDriver(), testTransfer()],
      ],
      [api.remove(2), 'DELETE', '/admin/extras/2', null, null],
    ];
    for (const [promise, method, url, body, response] of calls) {
      const request = http.expectOne({ method, url });
      expect(request.request.body).toEqual(body);
      request.flush(response);
      await promise;
    }
  });

  it('rejects an ApiError when the service is used in reservations', async () => {
    const removal = api.remove(1);
    http
      .expectOne({ method: 'DELETE', url: '/admin/extras/1' })
      .flush({ code: 'EXTRA_IN_USE' }, { status: 409, statusText: 'Conflict' });
    await expect(removal).rejects.toBeInstanceOf(ApiError);
    await expect(removal).rejects.toMatchObject({ code: 'EXTRA_IN_USE' });
  });
});
