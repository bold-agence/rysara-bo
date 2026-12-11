import { TestBed } from '@angular/core/testing';
import { PermissionChange, applyChange, groupByModule } from '../../core/users/permission-catalog';
import { PermissionActor } from '../../core/users/permission-rules';
import { TEST_CATALOG } from '../../testing/users-fakes';
import { PermissionPickerComponent } from './permission-picker.component';

describe('PermissionPickerComponent', () => {
  async function render(actor: PermissionActor, selected: string[], catalog = TEST_CATALOG) {
    TestBed.configureTestingModule({ imports: [PermissionPickerComponent] });
    const fixture = TestBed.createComponent(PermissionPickerComponent);
    fixture.componentRef.setInput('groups', groupByModule(catalog));
    fixture.componentRef.setInput('selected', new Set(selected));
    fixture.componentRef.setInput('actor', actor);
    fixture.componentRef.setInput('idPrefix', 'test');
    const emitted: PermissionChange[] = [];
    fixture.componentInstance.changed.subscribe((value) => emitted.push(value));
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    const box = (code: string) =>
      host.querySelector<HTMLInputElement>(`#test-${code.replace('.', '-')}`);
    return { host, box, emitted };
  }

  it('groups the boxes by module, with the labels of the API', async () => {
    const { host } = await render({ isSuperadmin: true, permissions: [] }, []);
    const titles = [...host.querySelectorAll('.group__title')].map((node) => node.textContent);
    // Groupes à 1 case, puis à 2 ; ordre de l'API entre groupes de même taille.
    expect(titles).toEqual(['Tableau de bord', 'Messages', 'Équipe', 'Réservations']);
    expect(host.querySelectorAll('input[type="checkbox"]')).toHaveLength(5);
    expect(host.textContent).toContain('Voir les réservations');
  });

  it('greys what the actor cannot grant, and explains why', async () => {
    const actor = { isSuperadmin: false, permissions: ['users.manage', 'reservations.view'] };
    const { box, host } = await render(actor, ['reservations.manage']);
    expect(box('reservations.view')?.disabled).toBe(false);
    expect(box('reservations.manage')?.disabled).toBe(true);
    expect(box('reservations.manage')?.checked).toBe(true);
    expect(box('users.manage')?.disabled).toBe(true);
    expect(host.textContent).toContain('Réservée au superadmin');
    expect(host.querySelector('.picker__note')?.textContent).toContain(
      "permissions que vous n'avez pas",
    );
  });

  it('greys nothing for the superadmin', async () => {
    const { host } = await render({ isSuperadmin: true, permissions: [] }, []);
    expect(host.querySelectorAll('input:disabled')).toHaveLength(0);
    expect(host.querySelector('.picker__note')).toBeNull();
  });

  it('shows a permission unknown to the back-office with the label of the API', async () => {
    const catalog = [...TEST_CATALOG, { code: 'spa.manage', module: 'spa', label: 'Gérer le spa' }];
    const { box, host } = await render({ isSuperadmin: true, permissions: [] }, [], catalog);
    expect(box('spa.manage')).not.toBeNull();
    expect(host.textContent).toContain('Gérer le spa');
  });

  it('sends each change, applied to the latest selection even after two quick clicks', async () => {
    const { box, emitted } = await render({ isSuperadmin: true, permissions: [] }, [
      'messages.read',
    ]);
    box('dashboard.view')?.click();
    box('messages.read')?.click();
    expect(emitted).toEqual([
      { code: 'dashboard.view', checked: true },
      { code: 'messages.read', checked: false },
    ]);
    const selected = emitted.reduce(applyChange, new Set(['messages.read']) as ReadonlySet<string>);
    expect([...selected]).toEqual(['dashboard.view']);
  });
});
