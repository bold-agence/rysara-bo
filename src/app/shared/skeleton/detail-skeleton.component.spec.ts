import { TestBed } from '@angular/core/testing';
import { DetailSkeletonComponent } from './detail-skeleton.component';

describe('DetailSkeletonComponent', () => {
  async function render(header?: boolean) {
    const fixture = TestBed.createComponent(DetailSkeletonComponent);
    fixture.componentRef.setInput('label', 'Chargement de la réservation…');
    if (header !== undefined) {
      fixture.componentRef.setInput('header', header);
    }
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('announces the loading, the grey bars being hidden from screen readers', async () => {
    const host = await render();
    const live = host.querySelector('[aria-live="polite"]');
    expect(live?.textContent).toBe('Chargement de la réservation…');
    expect(live?.classList).toContain('sr-only');
    const skeleton = host.querySelector('.skeleton');
    expect(skeleton?.getAttribute('aria-hidden')).toBe('true');
    expect(skeleton?.querySelector('.detail-skeleton__head')).not.toBeNull();
    // Mêmes colonnes que les fiches : rien ne bouge quand la fiche arrive.
    expect(skeleton?.querySelector('.columns > .card.main-column')).not.toBeNull();
    expect(skeleton?.querySelectorAll('.sk').length).toBeGreaterThan(5);
  });

  it('leaves the header out when the screen shows its own', async () => {
    const host = await render(false);
    expect(host.querySelector('.detail-skeleton__head')).toBeNull();
  });
});
