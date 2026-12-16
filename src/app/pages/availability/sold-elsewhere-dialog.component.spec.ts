import { TestBed } from '@angular/core/testing';
import { AvailabilityApi } from '../../core/availability/availability-api';
import { ApiError } from '../../core/http/api-error';
import { fakeAvailabilityApi, testGrid } from '../../testing/availability-fakes';
import { polyfillDialog } from '../../testing/users-fakes';
import {
  SoldElsewhereDialogComponent,
  SoldElsewhereSaved,
} from './sold-elsewhere-dialog.component';

describe('SoldElsewhereDialogComponent', () => {
  let api: ReturnType<typeof fakeAvailabilityApi>;

  beforeAll(() => polyfillDialog());

  beforeEach(() => {
    api = fakeAvailabilityApi();
    api.grid.mockImplementation((from, to) =>
      Promise.resolve(
        testGrid({
          from,
          count: Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000),
          cell: (id) => (id === 1 ? { booked: 1, freeRooms: 3 } : undefined),
        }),
      ),
    );
  });

  async function render() {
    TestBed.configureTestingModule({
      imports: [SoldElsewhereDialogComponent],
      providers: [{ provide: AvailabilityApi, useValue: api }],
    });
    const fixture = TestBed.createComponent(SoldElsewhereDialogComponent);
    fixture.componentRef.setInput('from', '2026-12-12');
    fixture.componentRef.setInput('to', '2026-12-13');
    fixture.componentRef.setInput('today', '2026-12-11');
    const saved: SoldElsewhereSaved[] = [];
    fixture.componentInstance.saved.subscribe((value) => saved.push(value));
    const settle = async () => {
      for (let i = 0; i < 3; i++) {
        await fixture.whenStable();
      }
    };
    await settle();
    const host = fixture.nativeElement as HTMLElement;
    const button = (label: string) =>
      host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
    const submit = host.querySelector<HTMLButtonElement>('button[type="submit"]');
    return { fixture, host, settle, button, submit, saved };
  }

  it('starts from the busiest night, without going under the reservations here', async () => {
    const { host, button, submit } = await render();
    expect(api.grid).toHaveBeenCalledWith('2026-12-12', '2026-12-13');
    const values = [...host.querySelectorAll('.av-val')].map((value) =>
      value.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(values).toEqual(['1sur 4', '0sur 1']);
    expect(host.textContent).toContain('1 réservée ici, déjà comptée');
    expect(button('Une chambre prise de moins : Chambre Jardin')?.disabled).toBe(true);
    expect(submit?.disabled).toBe(true);
  });

  it('saves the rooms taken per type in one request', async () => {
    const { host, settle, button, submit, saved } = await render();
    const result = { batchIds: ['b1', null], accommodations: [] };
    api.change.mockResolvedValue(result);
    button('Une chambre prise de plus : Chambre Jardin')?.click();
    button('Une chambre prise de plus : Chambre Jardin')?.click();
    await settle();
    expect(host.querySelector('.av-row.is-changed')).not.toBeNull();
    const source = host.querySelector<HTMLSelectElement>('#taken-source');
    source!.value = 'WHATSAPP';
    source!.dispatchEvent(new Event('change'));
    await settle();
    expect(submit?.disabled).toBe(false);
    submit?.click();
    await settle();
    expect(api.change).toHaveBeenCalledWith({
      action: 'SET_SOLD_ELSEWHERE',
      rows: [{ accommodationId: 1, from: '2026-12-12', to: '2026-12-13', taken: 3 }],
      source: 'WHATSAPP',
    });
    expect(saved).toEqual([{ result, message: 'Chambre Jardin : 3 chambres prises, 1 nuit' }]);
  });

  it('asks for the source when « Autre » is chosen, and shows refusals', async () => {
    const { host, settle, button, submit } = await render();
    button('Un studio pris de plus : Studio Baobab')?.click();
    const source = host.querySelector<HTMLSelectElement>('#taken-source');
    source!.value = 'OTHER';
    source!.dispatchEvent(new Event('change'));
    await settle();
    submit?.click();
    await settle();
    expect(api.change).not.toHaveBeenCalled();
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('Précisez la provenance.');

    const other = host.querySelector<HTMLInputElement>('#taken-other');
    other!.value = 'Agence Teranga';
    other!.dispatchEvent(new Event('input'));
    api.change.mockRejectedValue(new ApiError(409, 'NOT_ENOUGH_ROOMS'));
    submit?.click();
    await settle();
    expect(api.change).toHaveBeenCalledWith(
      expect.objectContaining({ source: 'OTHER', otherSource: 'Agence Teranga' }),
    );
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(
      "Il n'y a pas assez de chambres libres sur ces dates.",
    );
  });

  it('reloads the grid when the period grows', async () => {
    const { host, settle } = await render();
    const to = host.querySelector<HTMLInputElement>('#taken-to');
    to!.value = '2026-12-16';
    to!.dispatchEvent(new Event('change'));
    await settle();
    expect(api.grid).toHaveBeenLastCalledWith('2026-12-12', '2026-12-16');
    expect(host.textContent).toContain('4 nuits · du 12 déc. au 16 déc.');
  });
});
