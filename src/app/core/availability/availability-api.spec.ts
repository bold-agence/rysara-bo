import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { testBatch, testGrid } from '../../testing/availability-fakes';
import { AvailabilityApi } from './availability-api';

describe('AvailabilityApi', () => {
  let api: AvailabilityApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(AvailabilityApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('reads the grid of a period', async () => {
    const promise = api.grid('2026-12-11', '2027-01-10');
    const request = http.expectOne(
      (req) =>
        req.url === '/admin/availability' &&
        req.params.get('from') === '2026-12-11' &&
        req.params.get('to') === '2027-01-10',
    );
    expect(request.request.method).toBe('GET');
    request.flush(testGrid());
    expect((await promise).accommodations).toHaveLength(2);
  });

  it('posts a change and returns the recalculated rows', async () => {
    const promise = api.change({
      action: 'SELL_ELSEWHERE',
      accommodationIds: [1],
      from: '2026-12-12',
      to: '2026-12-13',
      quantity: 1,
    });
    const request = http.expectOne('/admin/availability/changes');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({
      action: 'SELL_ELSEWHERE',
      accommodationIds: [1],
      from: '2026-12-12',
      to: '2026-12-13',
      quantity: 1,
    });
    request.flush({ batchIds: ['b1'], accommodations: [] });
    expect((await promise).batchIds).toEqual(['b1']);
  });

  it('reads, updates and removes a batch', async () => {
    const id = testBatch().batchId;
    const read = api.batch(id);
    http.expectOne(`/admin/availability/batches/${id}`).flush(testBatch());
    expect((await read).reason).toBe('WORKS');

    const update = api.updateBatch(id, { to: '2026-12-22' });
    const patch = http.expectOne(`/admin/availability/batches/${id}`);
    expect(patch.request.method).toBe('PATCH');
    expect(patch.request.body).toEqual({ to: '2026-12-22' });
    patch.flush(testBatch({ to: '2026-12-22' }));
    await update;

    const remove = api.removeBatch(id);
    const request = http.expectOne(`/admin/availability/batches/${id}`);
    expect(request.request.method).toBe('DELETE');
    request.flush(null, { status: 204, statusText: 'No Content' });
    await remove;
  });

  it('rejects with the translated API error', async () => {
    const promise = api.change({
      action: 'CANCEL_SALE',
      accommodationIds: [1],
      from: '2026-12-12',
      to: '2026-12-13',
    });
    http
      .expectOne('/admin/availability/changes')
      .flush(
        { code: 'NOTHING_TO_CANCEL', message: 'Nothing to cancel.' },
        { status: 409, statusText: 'Conflict' },
      );
    await expect(promise).rejects.toMatchObject({
      code: 'NOTHING_TO_CANCEL',
      message: "Il n'y a rien à annuler sur ces dates.",
    });
  });
});
