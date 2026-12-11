import { TestBed } from '@angular/core/testing';
import { FilterChipsComponent } from './filter-chips.component';

describe('FilterChipsComponent', () => {
  it('shows nothing without an active filter', async () => {
    const fixture = TestBed.createComponent(FilterChipsComponent);
    fixture.componentRef.setInput('chips', []);
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).querySelector('.chips')).toBeNull();
  });

  it('removes one filter, or all of them', async () => {
    const fixture = TestBed.createComponent(FilterChipsComponent);
    fixture.componentRef.setInput('chips', [
      { key: 'q', label: 'Recherche : « diop »' },
      { key: 'unread', label: 'Non lus seulement' },
    ]);
    fixture.componentRef.setInput('results', '2 résultats');
    const removed: string[] = [];
    let cleared = 0;
    fixture.componentInstance.removed.subscribe((key) => removed.push(key));
    fixture.componentInstance.cleared.subscribe(() => cleared++);
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    const chips = [...host.querySelectorAll<HTMLButtonElement>('button.chip')];
    expect(chips.map((chip) => chip.getAttribute('aria-label'))).toEqual([
      'Retirer le filtre Recherche : « diop »',
      'Retirer le filtre Non lus seulement',
    ]);
    expect(host.querySelector('.chips__results')?.textContent).toBe('2 résultats');
    chips[1]?.click();
    host.querySelector<HTMLButtonElement>('.chips__clear')?.click();
    expect(removed).toEqual(['unread']);
    expect(cleared).toBe(1);
  });
});
