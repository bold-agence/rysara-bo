import { TestBed } from '@angular/core/testing';
import { SCROLL_LOCK_CLASS, ScrollLockService, canScroll } from './scroll-lock.service';

describe('ScrollLockService', () => {
  let lock: ScrollLockService;
  const root = () => document.documentElement;

  beforeEach(() => {
    lock = TestBed.inject(ScrollLockService);
  });

  afterEach(() => {
    while (lock.locked) {
      lock.unlock();
    }
    document.body.replaceChildren();
  });

  function wheel(target: Element, deltaY: number, init: WheelEventInit = {}): boolean {
    const event = new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    return event.defaultPrevented;
  }

  it('keeps the page frozen until the last window closes', () => {
    lock.lock();
    lock.lock();
    expect(root().classList).toContain(SCROLL_LOCK_CLASS);
    lock.unlock();
    expect(root().classList).toContain(SCROLL_LOCK_CLASS);
    lock.unlock();
    expect(root().classList).not.toContain(SCROLL_LOCK_CLASS);
    lock.unlock();
    expect(lock.locked).toBe(false);
  });

  it('stops the wheel behind the window and at the end of the window, never the zoom', () => {
    document.body.innerHTML = `
      <p id="behind">Page</p>
      <dialog open style="overflow-y: auto; height: 100px">
        <div id="short">Court</div>
        <div id="tall" style="height: 400px">Long</div>
      </dialog>`;
    const dialog = document.querySelector('dialog')!;
    // Tests sans mise en page : hauteurs de la fenêtre données ici (400 px de contenu, 100 visibles).
    Object.defineProperty(dialog, 'scrollHeight', { value: 400 });
    Object.defineProperty(dialog, 'clientHeight', { value: 100 });
    const behind = document.getElementById('behind')!;
    const inside = document.getElementById('tall')!;
    // Sans blocage, rien n'est retenu.
    expect(wheel(behind, 50)).toBe(false);
    lock.lock();
    expect(wheel(behind, 50)).toBe(true);
    // La fenêtre défile encore vers le bas, pas vers le haut (déjà en haut).
    expect(wheel(inside, 50)).toBe(false);
    expect(wheel(inside, -50)).toBe(true);
    dialog.scrollTop = 300;
    expect(wheel(inside, 50)).toBe(true);
    expect(wheel(inside, -50)).toBe(false);
    expect(wheel(behind, 50, { ctrlKey: true })).toBe(false);
    expect(wheel(behind, 0, { deltaX: 40 })).toBe(false);
    lock.unlock();
    expect(wheel(behind, 50)).toBe(false);
  });

  it('only counts blocks of the window that can still scroll', () => {
    document.body.innerHTML = `
      <div id="page" style="overflow-y: auto; height: 50px"><div style="height: 200px">
        <dialog open><span id="text">Texte</span></dialog>
      </div></div>`;
    // La page, au-dessus de la fenêtre, ne compte pas.
    expect(canScroll(document.getElementById('text')!, 50)).toBe(false);
  });
});
