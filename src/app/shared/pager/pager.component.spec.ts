import { TestBed } from '@angular/core/testing';
import { PagerComponent } from './pager.component';

describe('PagerComponent', () => {
  async function render(page: number, total: number) {
    const fixture = TestBed.createComponent(PagerComponent);
    fixture.componentRef.setInput('page', page);
    fixture.componentRef.setInput('total', total);
    fixture.componentRef.setInput('unit', ['message', 'messages']);
    fixture.componentRef.setInput('label', 'Pages des messages');
    const pages: number[] = [];
    fixture.componentInstance.pageChange.subscribe((value) => pages.push(value));
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    const button = (label: string) =>
      host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
    return { host, button, pages };
  }

  it('shows nothing for a single page', async () => {
    const { host } = await render(1, 10);
    expect(host.querySelector('nav')).toBeNull();
  });

  it('shows the range and the pages, like the template', async () => {
    const { host, button, pages } = await render(2, 73);
    expect(host.querySelector('nav')?.getAttribute('aria-label')).toBe('Pages des messages');
    expect(host.querySelector('.pager__range')?.textContent).toBe('11–20 sur 73 messages');
    expect(button('Page 2')?.getAttribute('aria-current')).toBe('page');
    expect(button('Page 1')?.getAttribute('aria-current')).toBeNull();
    button('Page suivante')?.click();
    button('Page précédente')?.click();
    button('Page 2')?.click();
    expect(pages).toEqual([3, 1]);
  });

  it('shows 10 rows per page by default', async () => {
    const { host } = await render(1, 11);
    expect(host.querySelector('.pager__range')?.textContent).toBe('1–10 sur 11 messages');
  });

  it('brings a page beyond the end back to the last one', async () => {
    const { host, button } = await render(9, 30);
    expect(host.querySelector('.pager__range')?.textContent).toBe('21–30 sur 30 messages');
    expect(button('Page suivante')?.disabled).toBe(true);
    expect(button('Page précédente')?.disabled).toBe(false);
  });
});
