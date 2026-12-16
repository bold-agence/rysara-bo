import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FadeInDirective } from './fade-in.directive';

@Component({
  imports: [FadeInDirective],
  template: `
    @if (shown()) {
      <ul [ryFadeIn]="tab()">
        <li>{{ page() }}</li>
      </ul>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class HostComponent {
  readonly shown = signal(true);
  readonly tab = signal('PENDING');
  readonly page = signal(1);
}

describe('FadeInDirective', () => {
  let animate: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    animate = vi.fn();
    (HTMLElement.prototype as Partial<HTMLElement>).animate = animate as never;
    window.matchMedia = vi.fn(() => ({ matches: false })) as unknown as typeof window.matchMedia;
  });

  afterEach(() => {
    delete (HTMLElement.prototype as Partial<HTMLElement>).animate;
  });

  async function render() {
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    return fixture;
  }

  it('fades the content in when it appears, then at each new tab only', async () => {
    const fixture = await render();
    expect(animate).toHaveBeenCalledTimes(1);
    expect(animate).toHaveBeenCalledWith([{ opacity: 0 }, { opacity: 1 }], {
      duration: 150,
      easing: 'ease-out',
    });
    // Autre page de la même liste : pas de fondu.
    fixture.componentInstance.page.set(2);
    await fixture.whenStable();
    expect(animate).toHaveBeenCalledTimes(1);
    fixture.componentInstance.tab.set('CONFIRMED');
    await fixture.whenStable();
    expect(animate).toHaveBeenCalledTimes(2);
    // Recréé (fin d'un chargement) : nouveau fondu.
    fixture.componentInstance.shown.set(false);
    await fixture.whenStable();
    fixture.componentInstance.shown.set(true);
    await fixture.whenStable();
    expect(animate).toHaveBeenCalledTimes(3);
  });

  it('does nothing when the system asks for reduced motion', async () => {
    window.matchMedia = vi.fn(() => ({ matches: true })) as unknown as typeof window.matchMedia;
    const fixture = await render();
    fixture.componentInstance.tab.set('CONFIRMED');
    await fixture.whenStable();
    expect(animate).not.toHaveBeenCalled();
  });
});
