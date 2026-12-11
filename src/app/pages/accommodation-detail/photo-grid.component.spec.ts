import { TestBed } from '@angular/core/testing';
import { PhotoGridComponent } from './photo-grid.component';

describe('PhotoGridComponent', () => {
  async function render(editable: boolean) {
    const fixture = TestBed.createComponent(PhotoGridComponent);
    fixture.componentRef.setInput('photos', [
      { id: 1, path: '/assets/g/r1.webp', altFr: 'Chambre', altEn: 'Room' },
      { id: 2, path: '/assets/test/absente.webp', altFr: 'Nouvelle photo', altEn: 'New photo' },
    ]);
    fixture.componentRef.setInput('siteUrl', 'https://www.example.com');
    fixture.componentRef.setInput('name', 'Chambre Standard');
    fixture.componentRef.setInput('editable', editable);
    await fixture.whenStable();
    return { fixture, host: fixture.nativeElement as HTMLElement };
  }

  it('offers « Ajouter une photo » greyed, until the upload exists', async () => {
    const { host } = await render(true);
    const add = host.querySelector<HTMLButtonElement>('.ph--add');
    expect(add?.disabled).toBe(true);
    expect(add?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Ajouter une photo Bientôt disponible',
    );
    expect(add?.getAttribute('aria-describedby')).toBe('photo-add-soon');
    const reader = await render(false);
    expect(reader.host.querySelector('.ph--add')).toBeNull();
  });

  it('says « Image introuvable » for a file missing from the site', async () => {
    const { host, fixture } = await render(true);
    const images = host.querySelectorAll<HTMLImageElement>('figure.ph img');
    expect(images).toHaveLength(2);
    images[1]?.dispatchEvent(new Event('error'));
    await fixture.whenStable();
    const figures = host.querySelectorAll('figure.ph');
    expect(figures[1]?.querySelector('img')).toBeNull();
    expect(figures[1]?.querySelector('.ph__broken')?.textContent).toBe(
      'Image introuvable : Nouvelle photo',
    );
    expect(figures[0]?.querySelector('img')).not.toBeNull();
  });
});
