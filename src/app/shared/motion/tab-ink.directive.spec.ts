import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TabInkDirective } from './tab-ink.directive';

@Component({
  imports: [TabInkDirective],
  template: `
    <div role="tablist" ryTabInk>
      @for (tab of tabs; track tab) {
        <button
          type="button"
          role="tab"
          class="tab"
          [class.is-on]="active() === tab"
          [attr.aria-selected]="active() === tab"
        >
          {{ tab }}
        </button>
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class HostComponent {
  readonly tabs = ['Équipe', 'Inviter une personne'];
  readonly active = signal('Équipe');
}

/** Boîte simulée (jsdom ne calcule pas la mise en page). */
function box(left: number, top: number, width: number, height: number): DOMRect {
  return { left, top, width, height, right: left + width, bottom: top + height } as DOMRect;
}

describe('TabInkDirective', () => {
  async function render() {
    const fixture = TestBed.createComponent(HostComponent);
    const host = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
    const list = host.querySelector<HTMLElement>('[role="tablist"]')!;
    const [first, second] = [...list.querySelectorAll<HTMLElement>('[role="tab"]')];
    list.getBoundingClientRect = () => box(100, 50, 600, 46);
    first!.getBoundingClientRect = () => box(100, 50, 80, 44);
    second!.getBoundingClientRect = () => box(206, 50, 190, 44);
    return { fixture, list };
  }

  const settle = () => new Promise((resolve) => setTimeout(resolve));

  it('slides the line under the new active tab, with transform only', async () => {
    const { fixture, list } = await render();
    expect(list.classList).toContain('tab-ink');
    expect(list.classList).toContain('tab-ink--ready');
    expect(list.classList).not.toContain('tab-ink--slide');

    fixture.componentInstance.active.set('Inviter une personne');
    await fixture.whenStable();
    await settle();
    expect(list.style.getPropertyValue('--tab-ink-x')).toBe('106px');
    expect(list.style.getPropertyValue('--tab-ink-y')).toBe('44px');
    expect(list.style.getPropertyValue('--tab-ink-w')).toBe('190');
    expect(list.classList).toContain('tab-ink--slide');
  });

  it('keeps the tab own line when no tab is active', async () => {
    const { fixture, list } = await render();
    fixture.componentInstance.active.set('');
    await fixture.whenStable();
    await settle();
    expect(list.classList).not.toContain('tab-ink--ready');
  });
});
