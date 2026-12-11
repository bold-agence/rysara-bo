import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { TEST_ICONS, testRoom, testStudio } from '../../testing/accommodations-fakes';
import { ApiError } from '../http/api-error';
import { AccommodationsApi } from './accommodations-api';

describe('AccommodationsApi', () => {
  let api: AccommodationsApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(AccommodationsApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('reads the list, one accommodation and the icons', async () => {
    const list = api.list();
    http
      .expectOne({ method: 'GET', url: '/admin/accommodations' })
      .flush([testRoom(), testStudio()]);
    expect(await list).toHaveLength(2);

    const one = api.get(2);
    http.expectOne({ method: 'GET', url: '/admin/accommodations/2' }).flush(testStudio());
    expect((await one).slug).toBe('studio-baobab');

    const icons = api.icons();
    http.expectOne({ method: 'GET', url: '/icons' }).flush(TEST_ICONS);
    expect(await icons).toHaveLength(3);
  });

  it('sends each change to its route', async () => {
    const calls: [Promise<unknown>, string, string, unknown][] = [
      [api.reorder([2, 1]), 'PUT', '/admin/accommodations/order', { ids: [2, 1] }],
      [
        api.updateContent(1, { nameEn: 'Room' }),
        'PATCH',
        '/admin/accommodations/1/content',
        { nameEn: 'Room' },
      ],
      [
        api.updateAmenities(1, [{ labelFr: 'Lit', labelEn: 'Bed', icon: null }]),
        'PUT',
        '/admin/accommodations/1/amenities',
        { amenities: [{ labelFr: 'Lit', labelEn: 'Bed', icon: null }] },
      ],
      [
        api.updatePricing(1, { stock: 3 }),
        'PATCH',
        '/admin/accommodations/1/pricing',
        { stock: 3 },
      ],
      [
        api.setVisibility(1, false),
        'PATCH',
        '/admin/accommodations/1/visibility',
        { isPublished: false },
      ],
      [
        api.updatePhoto(1, 10, { isCover: true }),
        'PATCH',
        '/admin/accommodations/1/photos/10',
        { isCover: true },
      ],
      [
        api.reorderPhotos(1, [11, 10]),
        'PUT',
        '/admin/accommodations/1/photos/order',
        { ids: [11, 10] },
      ],
      [api.removePhoto(1, 12), 'DELETE', '/admin/accommodations/1/photos/12', null],
    ];
    for (const [promise, method, url, body] of calls) {
      const request = http.expectOne({ method, url });
      expect(request.request.body).toEqual(body);
      request.flush(url.endsWith('/order') && !url.includes('photos') ? [testRoom()] : testRoom());
      await promise;
    }
  });

  it('rejects an ApiError with the code of the API', async () => {
    const promise = api.setVisibility(2, true);
    http
      .expectOne('/admin/accommodations/2/visibility')
      .flush(
        { statusCode: 409, code: 'ACCOMMODATION_INCOMPLETE', message: 'Accommodation incomplete' },
        { status: 409, statusText: 'Conflict' },
      );
    await expect(promise).rejects.toEqual(expect.any(ApiError));
    await expect(promise).rejects.toMatchObject({ code: 'ACCOMMODATION_INCOMPLETE' });
  });
});
