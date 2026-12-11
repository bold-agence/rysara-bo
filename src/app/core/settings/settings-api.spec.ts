import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { testSettings } from '../../testing/settings-fakes';
import { ApiError } from '../http/api-error';
import { SettingsApi } from './settings-api';

describe('SettingsApi', () => {
  let api: SettingsApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(SettingsApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('reads the settings', async () => {
    const settings = api.get();
    http.expectOne({ method: 'GET', url: '/admin/settings' }).flush(testSettings());
    expect((await settings).email).toBe('reception@example.com');
  });

  it('sends only the changed fields', async () => {
    const saved = api.update({ whatsapp: null, checkInTime: '14:00' });
    const request = http.expectOne({ method: 'PATCH', url: '/admin/settings' });
    expect(request.request.body).toEqual({ whatsapp: null, checkInTime: '14:00' });
    request.flush(testSettings({ whatsapp: null, checkInTime: '14:00' }));
    expect((await saved).checkInTime).toBe('14:00');
  });

  it('rejects an ApiError with the field errors', async () => {
    const saved = api.update({ whatsapp: null });
    http
      .expectOne({ method: 'PATCH', url: '/admin/settings' })
      .flush(
        { code: 'VALIDATION_FAILED', errors: { whatsapp: 'USED_IN_LETTER' } },
        { status: 400, statusText: 'Bad Request' },
      );
    await expect(saved).rejects.toBeInstanceOf(ApiError);
    await expect(saved).rejects.toMatchObject({ fields: { whatsapp: 'USED_IN_LETTER' } });
  });
});
