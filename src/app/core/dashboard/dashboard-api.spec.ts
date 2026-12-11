import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { testDashboard } from '../../testing/dashboard-fakes';
import { ApiError } from '../http/api-error';
import { DashboardApi } from './dashboard-api';

describe('DashboardApi', () => {
  let api: DashboardApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(DashboardApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('reads the dashboard', async () => {
    const dashboard = api.get();
    http.expectOne({ method: 'GET', url: '/admin/dashboard' }).flush(testDashboard());
    expect((await dashboard).counts.pendingReservations).toBe(3);
  });

  it('rejects an ApiError', async () => {
    const dashboard = api.get();
    http
      .expectOne('/admin/dashboard')
      .flush({ code: 'FORBIDDEN' }, { status: 403, statusText: 'Forbidden' });
    await expect(dashboard).rejects.toBeInstanceOf(ApiError);
    await expect(dashboard).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});
