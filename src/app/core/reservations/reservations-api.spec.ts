import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ApiError } from '../http/api-error';
import { ReservationLookupsService } from './reservation-lookups.service';
import { ReservationsApi } from './reservations-api';

describe('ReservationsApi', () => {
  let api: ReservationsApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(ReservationsApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const email = { sendEmail: true, subject: 'Objet', body: 'Texte' };

  it.each([
    ['get', () => api.get('RY-0001'), 'GET', '/admin/reservations/RY-0001', null],
    [
      'note',
      () => api.updateNote('RY-0001', null),
      'PATCH',
      '/admin/reservations/RY-0001/note',
      {
        internalNote: null,
      },
    ],
    [
      'confirm',
      () => api.confirm('RY-0001', email),
      'POST',
      '/admin/reservations/RY-0001/confirm',
      email,
    ],
    [
      'decline',
      () => api.decline('RY-0001', 'FULLY_BOOKED', email),
      'POST',
      '/admin/reservations/RY-0001/decline',
      { reason: 'FULLY_BOOKED', ...email },
    ],
    ['cancel', () => api.cancel('RY-0001'), 'POST', '/admin/reservations/RY-0001/cancel', {}],
    [
      'reset',
      () => api.resetToPending('RY-0001'),
      'POST',
      '/admin/reservations/RY-0001/reset-to-pending',
      {},
    ],
    ['remove', () => api.remove('RY-0001'), 'DELETE', '/admin/reservations/RY-0001', null],
    [
      'extras',
      () => api.updateExtras('RY-0001', [{ code: 'CAR', days: 2 }], { sendEmail: false }),
      'PUT',
      '/admin/reservations/RY-0001/extras',
      { extras: [{ code: 'CAR', days: 2 }], sendEmail: false },
    ],
    [
      'update',
      () => api.update('RY-0001', { adults: 3, amountMode: 'CALCULATED' }),
      'PATCH',
      '/admin/reservations/RY-0001',
      { adults: 3, amountMode: 'CALCULATED' },
    ],
    ['options', () => api.accommodationOptions(), 'GET', '/admin/accommodations/options', null],
    ['extras list', () => api.publicExtras(), 'GET', '/extras', null],
    [
      'confirmation preview',
      () => api.confirmationPreview('RY-0001'),
      'GET',
      '/admin/reservations/RY-0001/confirmation-preview',
      null,
    ],
  ] as const)('%s → %s %s', async (_name, call, method, url, body) => {
    const done = call();
    const request = http.expectOne(url);
    expect(request.request.method).toBe(method);
    expect(request.request.body).toEqual(body);
    request.flush(method === 'DELETE' ? null : {});
    await done;
  });

  it('sends only the filled filters', async () => {
    const done = api.list({ status: 'PENDING', q: '', page: 2, perPage: 25, source: undefined });
    const request = http.expectOne((req) => req.url === '/admin/reservations');
    expect(request.request.params.keys().sort()).toEqual(['page', 'perPage', 'status']);
    expect(request.request.params.get('page')).toBe('2');
    request.flush({});
    await done;
  });

  it('encodes the reference in the address', async () => {
    const done = api.get('RY-0001/../x');
    http.expectOne('/admin/reservations/RY-0001%2F..%2Fx').flush({});
    await done;
  });

  it('asks the decline preview with the reason', async () => {
    const done = api.declinePreview('RY-0001', 'CAPACITY_EXCEEDED');
    const request = http.expectOne(
      (req) => req.url === '/admin/reservations/RY-0001/decline-preview',
    );
    expect(request.request.params.get('reason')).toBe('CAPACITY_EXCEEDED');
    request.flush({});
    await done;
  });

  it('keeps only the amount of the quote', async () => {
    const body = {
      accommodation: 'chambre-jardin',
      checkIn: '2026-12-12',
      checkOut: '2026-12-15',
      roomCount: 1,
      adults: 2,
      children: 0,
      extras: ['BREAKFAST'],
    };
    const done = api.quote(body);
    const request = http.expectOne('/reservations/quote');
    expect(request.request.body).toEqual(body);
    request.flush({ amount: 150000, onQuote: false, nights: 3, lines: [] });
    expect(await done).toEqual({ amount: 150000, onQuote: false });
  });

  it('blocks rooms through the availability changes', async () => {
    const done = api.blockMaintenance({
      accommodationId: 2,
      from: '2026-12-20',
      to: '2026-12-22',
      quantity: 1,
      reason: 'WORKS',
      note: 'Peinture',
    });
    const request = http.expectOne('/admin/availability/changes');
    expect(request.request.body).toEqual({
      action: 'BLOCK_MAINTENANCE',
      accommodationIds: [2],
      from: '2026-12-20',
      to: '2026-12-22',
      quantity: 1,
      reason: 'WORKS',
      note: 'Peinture',
    });
    request.flush(null);
    await done;
  });

  it('rejects an ApiError with the full nights', async () => {
    const done = api.confirm('RY-0001', {});
    http.expectOne('/admin/reservations/RY-0001/confirm').flush(
      {
        statusCode: 409,
        code: 'NOT_ENOUGH_ROOMS',
        message: 'Not enough rooms',
        conflicts: [{ accommodationId: 1, night: '2026-12-12', requested: 1, available: 0 }, 'x'],
      },
      { status: 409, statusText: 'Conflict' },
    );
    const error = await done.catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).code).toBe('NOT_ENOUGH_ROOMS');
    expect((error as ApiError).conflicts).toEqual([
      { accommodationId: 1, night: '2026-12-12', requested: 1, available: 0 },
    ]);
  });
});

describe('ReservationLookupsService', () => {
  let http: HttpTestingController;
  let lookups: ReservationLookupsService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    lookups = TestBed.inject(ReservationLookupsService);
  });

  afterEach(() => http.verify());

  it('asks the lists once', async () => {
    const first = lookups.accommodations();
    const second = lookups.accommodations();
    http.expectOne('/admin/accommodations/options').flush([]);
    http.expectOne('/accommodations').flush([]);
    expect(await first).toEqual([]);
    expect(await second).toEqual([]);
    expect(await lookups.accommodations()).toEqual([]);
  });

  it('adds the category of each accommodation, read in the public list', async () => {
    const option = (slug: string, stock: number) => ({
      id: stock,
      slug,
      nameFr: slug,
      isPublished: true,
      stock,
      maxAdults: 2,
      maxChildren: 0,
    });
    const pending = lookups.accommodations();
    http
      .expectOne('/admin/accommodations/options')
      .flush([option('studio-imran', 1), option('chambre-standard', 4), option('masque', 1)]);
    http
      .expectOne('/accommodations')
      .flush([{ slug: 'studio-imran', category: 'STUDIO', name: { fr: 'Studio', en: 'Studio' } }]);
    // Masqué et d'une seule unité : catégorie inconnue ; stock > 1 : des chambres.
    expect((await pending).map(({ category }) => category)).toEqual(['STUDIO', 'ROOM', null]);
  });

  it('still gives the accommodations when the public list fails', async () => {
    const pending = lookups.accommodations();
    http.expectOne('/admin/accommodations/options').flush([]);
    http.expectOne('/accommodations').flush(null, { status: 500, statusText: 'Error' });
    expect(await pending).toEqual([]);
  });

  it('asks again after a failure', async () => {
    const failed = lookups.extras();
    http.expectOne('/extras').flush(null, { status: 500, statusText: 'Error' });
    await expect(failed).rejects.toBeInstanceOf(ApiError);
    const retried = lookups.extras();
    http.expectOne('/extras').flush([]);
    expect(await retried).toEqual([]);
  });
});
