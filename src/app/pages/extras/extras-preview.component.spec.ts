import { TestBed } from '@angular/core/testing';
import { AdminExtra } from '../../core/extras/extras.model';
import { testDriver, testSpa, testTransfer } from '../../testing/extras-fakes';
import { ExtrasPreviewComponent } from './extras-preview.component';

const NBSP = '\u00a0';

describe('ExtrasPreviewComponent', () => {
  async function render(extras: readonly AdminExtra[]) {
    const fixture = TestBed.createComponent(ExtrasPreviewComponent);
    fixture.componentRef.setInput('extras', extras);
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    const text = (selector: string) =>
      [...host.querySelectorAll(selector)].map((element) =>
        element.textContent?.replace(/\s+/g, ' ').trim(),
      );
    return { host, text };
  }

  it('shows only the online services, in order, with the API prices and no total', async () => {
    const { host, text } = await render([testTransfer(), testDriver(), testSpa()]);
    expect(text('.svc__txt b')).toEqual(['Transfert aéroport', 'Massage en chambre']);
    expect(text('.svc__txt small')).toEqual(['Aller simple, par chambre', 'Confirmé par l’hôtel']);
    // text() ramène les espaces insécables à des espaces simples.
    expect(text('.svc__price')).toEqual(['35 000 FCFA', 'Sur demande']);
    expect(host.textContent).toContain('Services & options');
    // Pas de ligne « Ajouté à l'estimation » du template : le total vient du devis de l'API.
    expect(host.textContent).not.toContain('Ajouté à');
    expect(host.textContent).not.toMatch(/total/i);
    // Ni case à cocher ni bouton : un aperçu, pas un formulaire.
    expect(host.querySelectorAll('input, button')).toHaveLength(0);
  });

  it('keeps the name and the price in separate grid cells (a long name wraps)', async () => {
    const long = testDriver({
      isPublished: true,
      nameFr: 'Voiture avec chauffeur privé pour toute la journée et la soirée',
    });
    const { host } = await render([long]);
    const row = host.querySelector('.svc');
    expect(row?.children).toHaveLength(3);
    expect(row?.querySelector('.svc__txt b')?.textContent).toContain('Voiture avec chauffeur');
    expect(row?.querySelector('.svc__price')?.textContent?.trim()).toBe(
      `25${NBSP}000${NBSP}FCFA / jour`,
    );
  });

  it('says that the section is absent from the site when nothing is online', async () => {
    const { host, text } = await render([testDriver()]);
    expect(host.querySelector('.svc')).toBeNull();
    expect(text('.site__empty')).toEqual([
      "Aucun service en ligne : la rubrique n'apparaît pas sur le site.",
    ]);
  });
});
