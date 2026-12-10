import { TestBed } from '@angular/core/testing';
import { TOAST_DURATION_MS, ToastService } from './toast.service';

describe('ToastService', () => {
  afterEach(() => vi.useRealTimers());

  it('shows one message at a time and hides it after a while', () => {
    vi.useFakeTimers();
    const toast = TestBed.inject(ToastService);
    toast.show('Premier');
    toast.show('Second');
    expect(toast.message()?.text).toBe('Second');
    vi.advanceTimersByTime(TOAST_DURATION_MS);
    expect(toast.message()).toBeNull();
  });
});
