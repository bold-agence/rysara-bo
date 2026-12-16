import { AnimationCallbackEvent } from '@angular/core';
import { DIALOG_CLOSE_MS, waitForDialogExit } from './dialog-exit';

describe('waitForDialogExit', () => {
  let host: HTMLElement;
  let dialog: HTMLDialogElement;
  let event: AnimationCallbackEvent;

  beforeEach(() => {
    host = document.createElement('ry-confirm-dialog');
    dialog = document.createElement('dialog');
    host.append(dialog);
    event = { target: host, animationComplete: vi.fn() };
    window.matchMedia = vi.fn(() => ({ matches: false })) as unknown as typeof window.matchMedia;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function supportOverlay(supported: boolean): void {
    vi.stubGlobal('CSS', { supports: vi.fn(() => supported) });
  }

  function fadeEnded(property = 'opacity'): void {
    const end = new Event('transitionend') as TransitionEvent;
    Object.defineProperty(end, 'propertyName', { value: property });
    dialog.dispatchEvent(end);
  }

  it('removes the window once its closing fade has ended', () => {
    supportOverlay(true);
    waitForDialogExit(event);
    expect(event.animationComplete).not.toHaveBeenCalled();
    fadeEnded('translate');
    expect(event.animationComplete).not.toHaveBeenCalled();
    fadeEnded();
    fadeEnded();
    expect(event.animationComplete).toHaveBeenCalledTimes(1);
  });

  it('never keeps it longer than the fade, even without the end event', () => {
    vi.useFakeTimers();
    supportOverlay(true);
    waitForDialogExit(event);
    vi.advanceTimersByTime(DIALOG_CLOSE_MS + 49);
    expect(event.animationComplete).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(event.animationComplete).toHaveBeenCalledTimes(1);
  });

  it('removes it at once when the browser closes without a fade, or with reduced motion', () => {
    supportOverlay(false);
    waitForDialogExit(event);
    expect(event.animationComplete).toHaveBeenCalledTimes(1);

    supportOverlay(true);
    window.matchMedia = vi.fn(() => ({ matches: true })) as unknown as typeof window.matchMedia;
    const other = { target: host, animationComplete: vi.fn() };
    waitForDialogExit(other);
    expect(other.animationComplete).toHaveBeenCalledTimes(1);
  });
});
