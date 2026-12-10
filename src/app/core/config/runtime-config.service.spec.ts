import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { RUNTIME_CONFIG_PATH, RuntimeConfigService } from './runtime-config.service';

describe('RuntimeConfigService', () => {
  const config = { apiUrl: 'https://api.example.com/api', siteUrl: 'https://www.example.com' };
  let service: RuntimeConfigService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(RuntimeConfigService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('refuses to be read before loading', () => {
    expect(() => service.config).toThrowError(/before it was loaded/);
  });

  it('loads config.json relative to the base href', async () => {
    const loading = service.load();
    const request = http.expectOne(RUNTIME_CONFIG_PATH);
    expect(request.request.headers.get('Cache-Control')).toBe('no-cache');
    request.flush(config);
    await expect(loading).resolves.toEqual(config);
    expect(service.config).toEqual(config);
  });

  it('fails when the file is invalid (no default value)', async () => {
    const loading = service.load();
    http.expectOne(RUNTIME_CONFIG_PATH).flush({ apiUrl: config.apiUrl });
    await expect(loading).rejects.toThrowError(/Invalid config\.json/);
    expect(() => service.config).toThrowError();
  });

  it('fails when the file is missing', async () => {
    const loading = service.load();
    http.expectOne(RUNTIME_CONFIG_PATH).flush('', { status: 404, statusText: 'Not Found' });
    await expect(loading).rejects.toBeTruthy();
  });
});
