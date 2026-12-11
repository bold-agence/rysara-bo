import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AvailabilityApi } from '../../core/availability/availability-api';
import { BatchDetail } from '../../core/availability/availability.model';
import { ApiError } from '../../core/http/api-error';
import { ReservationsApi } from '../../core/reservations/reservations-api';
import { ReservationDetail } from '../../core/reservations/reservations.model';
import { fakeAvailabilityApi, testBatch } from '../../testing/availability-fakes';
import { fakeReservationsApi, testDetail } from '../../testing/reservations-fakes';
import { polyfillDialog } from '../../testing/users-fakes';
import {
  FormPreset,
  FormResult,
  QUOTE_DELAY_MS,
  ReservationFormDialogComponent,
} from './reservation-form-dialog.component';

describe('ReservationFormDialogComponent', () => {
  let api: ReturnType<typeof fakeReservationsApi>;
  let availability: ReturnType<typeof fakeAvailabilityApi>;

  beforeAll(() => polyfillDialog());

  beforeEach(() => {
    api = fakeReservationsApi();
    availability = fakeAvailabilityApi();
    api.quote.mockResolvedValue({ amount: 150000, onQuote: false });
  });

  async function render(
    options: {
      reservation?: ReservationDetail | null;
      allowBlock?: boolean;
      allowReservation?: boolean;
      preset?: FormPreset | null;
      batch?: BatchDetail | null;
    } = {},
  ) {
    TestBed.configureTestingModule({
      imports: [ReservationFormDialogComponent],
      providers: [
        { provide: ReservationsApi, useValue: api },
        { provide: AvailabilityApi, useValue: availability },
      ],
    });
    const fixture: ComponentFixture<ReservationFormDialogComponent> = TestBed.createComponent(
      ReservationFormDialogComponent,
    );
    fixture.componentRef.setInput('reservation', options.reservation ?? null);
    fixture.componentRef.setInput('allowBlock', options.allowBlock ?? false);
    fixture.componentRef.setInput('allowReservation', options.allowReservation ?? true);
    fixture.componentRef.setInput('preset', options.preset ?? null);
    fixture.componentRef.setInput('batch', options.batch ?? null);
    const results: FormResult[] = [];
    fixture.componentInstance.saved.subscribe((result) => results.push(result));
    await fixture.whenStable();
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    const field = <T extends HTMLElement>(id: string) => {
      const element = host.querySelector<T>(`#form-${id}`);
      if (!element) throw new Error(`Missing #form-${id}`);
      return element;
    };
    const type = async (id: string, value: string) => {
      const input = field<HTMLInputElement>(id);
      input.value = value;
      input.dispatchEvent(new Event('input'));
      await fixture.whenStable();
    };
    const choose = async (id: string, label: string) => {
      const select = field<HTMLSelectElement>(id);
      const option = [...select.options].find((item) => item.textContent?.trim() === label);
      if (!option) throw new Error(`Missing option ${label}`);
      select.value = option.value;
      select.dispatchEvent(new Event('change'));
      await fixture.whenStable();
    };
    const submit = async () => {
      host.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
      await fixture.whenStable();
      await fixture.whenStable();
    };
    const hint = () => field('amount-hint').textContent?.trim();
    return { fixture, host, field, type, choose, submit, hint, results };
  }

  it('offers only the online accommodations for a new reservation', async () => {
    const { field, host } = await render();
    const labels = [...field<HTMLSelectElement>('accommodationId').options].map((option) =>
      option.textContent?.trim(),
    );
    expect(labels).toEqual(['Choisir un hébergement', 'Chambre Jardin', 'Suite Terrasse']);
    expect(host.querySelector('[role="tablist"]')).toBeNull();
    expect(host.querySelector('#form-sendEmail')).toBeNull();
  });

  it('keeps the offline accommodation of an existing reservation', async () => {
    const reservation = testDetail({
      source: 'PHONE',
      accommodation: { id: 3, slug: 'bungalow-ancien', nameFr: 'Bungalow ancien' },
    } as Partial<ReservationDetail>);
    const { field, hint } = await render({ reservation });
    const select = field<HTMLSelectElement>('accommodationId');
    expect(select.selectedOptions[0]?.textContent?.trim()).toBe('Bungalow ancien (hors ligne)');
    expect(hint()).toBe("Calculé par l'API à l'enregistrement");
    expect(api.quote).not.toHaveBeenCalled();
  });

  const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  it('estimates the amount 400 ms after the last change, the typed amount first', async () => {
    const { choose, type, hint, fixture } = await render();
    await choose('accommodationId', 'Chambre Jardin');
    expect(hint()).toBe('Estimation en cours…');
    await choose('adults', '3');
    await pause(QUOTE_DELAY_MS / 2);
    expect(api.quote).not.toHaveBeenCalled();
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(hint()).toBe('Estimation : 150\u00a0000\u00a0FCFA');
    });
    expect(api.quote).toHaveBeenCalledTimes(1);
    expect(api.quote.mock.calls[0]?.[0]).toMatchObject({
      accommodation: 'chambre-jardin',
      adults: 3,
      extras: [],
    });
    await type('amount', '120 000');
    expect(hint()).toBe("Saisi à la main : il remplace l'estimation.");
    await pause(QUOTE_DELAY_MS + 100);
    expect(api.quote).toHaveBeenCalledTimes(1);
  });

  it('falls back on the API amount when the quote fails', async () => {
    api.quote.mockRejectedValue(new ApiError(429, 'TOO_MANY_REQUESTS'));
    const { choose, hint, fixture } = await render();
    await choose('accommodationId', 'Suite Terrasse');
    expect(hint()).toBe('Estimation en cours…');
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(api.quote).toHaveBeenCalled();
      expect(hint()).toBe("Calculé par l'API à l'enregistrement");
    });
  });

  it('checks the fields before sending, in French', async () => {
    const { submit, host, field } = await render();
    await submit();
    expect(api.create).not.toHaveBeenCalled();
    expect(host.querySelector('#form-accommodationId-error')?.textContent).toBe(
      "Choisissez l'hébergement.",
    );
    expect(host.querySelector('#form-lastName-error')?.textContent).toBe(
      'Indiquez le nom du client.',
    );
    expect(field('lastName').getAttribute('aria-invalid')).toBe('true');
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(
      'Certains champs sont à corriger.',
    );
  });

  it('creates the reservation and shows the API errors under the fields', async () => {
    const { choose, type, submit, host, results } = await render();
    await choose('accommodationId', 'Chambre Jardin');
    await type('lastName', 'Diop');
    await type('email', 'aminata.diop@example.com');
    api.create.mockRejectedValueOnce(
      new ApiError(400, 'VALIDATION_FAILED', { 'guest.email': 'INVALID_EMAIL' }),
    );
    await submit();
    expect(host.querySelector('#form-email-error')).not.toBeNull();
    expect(results).toEqual([]);

    const created = testDetail({ reference: 'RY-0042', source: 'BOOKING' });
    api.create.mockResolvedValueOnce(created);
    await submit();
    expect(api.create.mock.calls[1]?.[0]).toMatchObject({
      accommodationId: 1,
      guest: { lastName: 'Diop', email: 'aminata.diop@example.com' },
      source: 'BOOKING',
      status: 'CONFIRMED',
    });
    expect(api.create.mock.calls[1]?.[0]).not.toHaveProperty('amount');
    expect(results).toEqual([{ kind: 'created', reservation: created }]);
  });

  it('lists the full nights of a refusal', async () => {
    const { choose, type, submit, host } = await render();
    await choose('accommodationId', 'Chambre Jardin');
    await type('lastName', 'Diop');
    api.create.mockRejectedValue(
      new ApiError(409, 'NOT_ENOUGH_ROOMS', {}, [
        { accommodationId: 1, night: '2026-12-12', requested: 1, available: 0 },
      ]),
    );
    await submit();
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(
      'Nuits complètes : 12 déc.',
    );
  });

  it('blocks rooms from the « Indisponibilité » tab', async () => {
    const { host, choose, type, submit, results, fixture } = await render({ allowBlock: true });
    const tabs = [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    expect(tabs.map((tab) => tab.textContent?.trim())).toEqual(['Réservation', 'Indisponibilité']);
    tabs[1]?.click();
    await fixture.whenStable();
    expect(host.querySelector('h2')?.textContent).toBe('Rendre indisponible');
    expect(host.querySelector('#form-lastName')).toBeNull();
    await choose('accommodationId', 'Suite Terrasse');
    await choose('reason', 'Entretien');
    await type('internalNote', 'Peinture');
    await submit();
    const block = api.blockMaintenance.mock.calls[0]?.[0];
    expect(block).toMatchObject({
      accommodationId: 2,
      quantity: 1,
      reason: 'UPKEEP',
      note: 'Peinture',
    });
    expect(results).toEqual([
      { kind: 'blocked', accommodation: 'Suite Terrasse', from: block?.from, to: block?.to },
    ]);
  });

  it('offers the updated confirmation e-mail for a confirmed reservation, unchecked', async () => {
    const reservation = testDetail({ status: 'CONFIRMED' });
    const updated = { ...testDetail({ status: 'CONFIRMED', adults: 3 }), emailSent: true };
    api.update.mockResolvedValue(updated);
    const { host, field, choose, submit, results, fixture } = await render({ reservation });
    expect(host.querySelector('h2')?.textContent).toBe('Modifier la réservation');
    expect(host.querySelector('#form-source')).toBeNull();
    expect(host.textContent).toContain('Site (demande du client)');
    const box = field<HTMLInputElement>('sendEmail');
    expect(box.checked).toBe(false);
    await choose('adults', '3');
    box.click();
    await fixture.whenStable();
    await submit();
    expect(api.update).toHaveBeenCalledWith('RY-0001', { adults: 3, sendEmail: true });
    expect(results).toEqual([{ kind: 'updated', reservation: updated, emailRequested: true }]);
  });

  it('closes without request when nothing changed', async () => {
    const { submit, results } = await render({ reservation: testDetail({ status: 'CONFIRMED' }) });
    await submit();
    expect(api.update).not.toHaveBeenCalled();
    expect(results).toEqual([{ kind: 'updated', reservation: null, emailRequested: false }]);
  });

  it('opens on the night chosen in the availability grid', async () => {
    const { host, field } = await render({
      allowBlock: true,
      allowReservation: false,
      preset: { kind: 'reservation', accommodationId: 2, from: '2026-12-20', to: '2026-12-21' },
    });
    // Sans reservations.manage : l'indisponibilité seule, sans onglets.
    expect(host.querySelector('[role="tablist"]')).toBeNull();
    expect(host.querySelector('h2')?.textContent).toBe('Rendre indisponible');
    expect(
      field<HTMLSelectElement>('accommodationId').selectedOptions[0]?.textContent?.trim(),
    ).toBe('Suite Terrasse');
    expect(field<HTMLInputElement>('checkIn').value).toBe('2026-12-20');
    expect(field<HTMLInputElement>('checkOut').value).toBe('2026-12-21');
  });

  it('edits an upcoming unavailability with only the changed fields', async () => {
    availability.updateBatch.mockResolvedValue(testBatch({ to: '2026-12-24' }));
    const { host, field, type, choose, submit, results } = await render({ batch: testBatch() });
    expect(host.querySelector('h2')?.textContent).toBe("Modifier l'indisponibilité");
    expect(host.querySelector('[role="tablist"]')).toBeNull();
    expect(field<HTMLTextAreaElement>('internalNote').value).toBe('Peinture');
    await type('checkOut', '2026-12-24');
    await choose('reason', 'Entretien');
    await submit();
    expect(availability.updateBatch).toHaveBeenCalledWith(testBatch().batchId, {
      to: '2026-12-24',
      reason: 'UPKEEP',
    });
    expect(results).toEqual([{ kind: 'batchUpdated', changed: true }]);
  });

  it('keeps the started part of an unavailability', async () => {
    const batch = testBatch({
      status: 'IN_PROGRESS',
      from: '2026-12-01',
      accommodations: [
        { id: 1, slug: 'chambre-jardin', nameFr: 'Chambre Jardin' },
        { id: 2, slug: 'suite-terrasse', nameFr: 'Suite Terrasse' },
      ],
    });
    const { host, field, submit, results } = await render({ batch });
    expect(host.querySelector('#form-accommodationId')).toBeNull();
    expect(host.textContent).toContain('Chambre Jardin, Suite Terrasse');
    expect(field<HTMLInputElement>('checkIn').disabled).toBe(true);
    expect(field<HTMLSelectElement>('roomCount').disabled).toBe(true);
    expect(host.textContent).toContain('seules la réouverture, le motif et la note se changent');
    await submit();
    expect(availability.updateBatch).not.toHaveBeenCalled();
    expect(results).toEqual([{ kind: 'batchUpdated', changed: false }]);
  });

  it('lifts an unavailability after a confirmation in the same window', async () => {
    const { host, fixture, submit, results } = await render({
      batch: testBatch({ status: 'IN_PROGRESS', from: '2026-12-01' }),
    });
    const lift = [...host.querySelectorAll<HTMLButtonElement>('button.lnk')].find(
      (button) => button.textContent?.trim() === "Lever l'indisponibilité",
    );
    lift?.click();
    await fixture.whenStable();
    expect(host.querySelector('h2')?.textContent).toBe("Lever l'indisponibilité");
    expect(host.textContent).toContain("Les nuits à partir d'aujourd'hui redeviennent libres.");
    expect(host.querySelector('button[type="submit"]')?.textContent?.trim()).toBe('Lever');
    await submit();
    expect(availability.removeBatch).toHaveBeenCalledWith(testBatch().batchId);
    expect(results).toEqual([{ kind: 'batchLifted', started: true }]);
  });
});
