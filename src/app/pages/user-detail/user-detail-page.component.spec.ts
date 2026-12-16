import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { PermissionCode } from '../../core/auth/permissions';
import { UserProfile } from '../../core/auth/session.model';
import { SessionService } from '../../core/auth/session.service';
import { ApiError } from '../../core/http/api-error';
import { UsersApi } from '../../core/users/users-api';
import { UserSummary } from '../../core/users/users.model';
import { ToastService } from '../../core/ui/toast.service';
import { testUser } from '../../testing/auth-fakes';
import { fakeSession, fakeUsersApi, polyfillDialog, testSummary } from '../../testing/users-fakes';
import { UserDetailPageComponent } from './user-detail-page.component';

const SUPERADMIN = testUser({ id: 1, isSuperadmin: true });
const MANAGER = testUser({
  id: 1,
  permissions: ['users.manage', 'reservations.view', 'messages.read'] as PermissionCode[],
});

describe('UserDetailPageComponent', () => {
  let api: ReturnType<typeof fakeUsersApi>;
  let session: ReturnType<typeof fakeSession>;

  beforeAll(() => polyfillDialog());

  async function render(actor: UserProfile, target: UserSummary | ApiError) {
    api = fakeUsersApi();
    if (target instanceof ApiError) {
      api.get.mockRejectedValue(target);
    } else {
      api.get.mockResolvedValue(target);
    }
    session = fakeSession(actor);
    TestBed.configureTestingModule({
      imports: [UserDetailPageComponent],
      providers: [
        provideRouter([]),
        { provide: UsersApi, useValue: api },
        { provide: SessionService, useValue: session },
      ],
    });
    const fixture = TestBed.createComponent(UserDetailPageComponent);
    fixture.componentRef.setInput('id', target instanceof ApiError ? '99' : String(target.id));
    document.body.appendChild(fixture.nativeElement);
    await fixture.whenStable();
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    const button = (name: string) =>
      [...host.querySelectorAll<HTMLButtonElement>('button')].find(
        (node) => node.textContent?.trim() === name,
      );
    const settle = async () => {
      await fixture.whenStable();
      await fixture.whenStable();
    };
    return { fixture, host, button, settle };
  }

  it('shows the profile, and only the actions allowed on an active account', async () => {
    const { host, button } = await render(SUPERADMIN, testSummary());
    expect(host.querySelector('h1')?.textContent).toContain('Fatou Ba');
    expect(host.textContent).toContain('fatou.ba@example.com');
    expect(button('Désactiver le compte')).toBeDefined();
    expect(button('Réactiver le compte')).toBeUndefined();
    expect(button("Renvoyer l'invitation")).toBeUndefined();
    expect(button('Supprimer le compte')).toBeDefined();
    expect(button('Transférer le rôle de superadmin')).toBeDefined();
  });

  it('puts the permissions under both columns, the save button right under the boxes', async () => {
    const { host } = await render(SUPERADMIN, testSummary());
    const block = host.querySelector('.permissions-card');
    expect(block?.querySelector('h2')?.textContent).toBe('Permissions');
    expect(block?.closest('.columns')).toBeNull();
    expect(block?.previousElementSibling?.classList.contains('columns')).toBe(true);
    const form = block?.querySelector('form');
    expect(
      form?.lastElementChild?.querySelector('button[type="submit"]')?.textContent?.trim(),
    ).toBe('Enregistrer les permissions');
    expect(form?.querySelector('ry-permission-picker')).not.toBeNull();
  });

  it('offers to resend an invitation, and no transfer to an invited person', async () => {
    const { button, settle } = await render(SUPERADMIN, testSummary({ status: 'INVITED' }));
    expect(button('Transférer le rôle de superadmin')).toBeUndefined();
    button("Renvoyer l'invitation")?.click();
    await settle();
    expect(api.resendInvitation).toHaveBeenCalledWith(7);
    expect(TestBed.inject(ToastService).message()?.text).toBe(
      'Invitation renvoyée à fatou.ba@example.com',
    );
  });

  it('keeps the transfer for the superadmin', async () => {
    const { button } = await render(MANAGER, testSummary());
    expect(button('Désactiver le compte')).toBeDefined();
    expect(button('Transférer le rôle de superadmin')).toBeUndefined();
  });

  it.each([
    [SUPERADMIN, testSummary({ id: 1, canManage: false }), "C'est votre compte"],
    [MANAGER, testSummary({ id: 2, isSuperadmin: true, canManage: false }), 'Personne ne peut'],
    [
      MANAGER,
      testSummary({ permissions: ['users.manage'], canManage: false }),
      'seul le superadmin peut',
    ],
  ])(
    'shows no action when canManage is false (%#), with the reason',
    async (actor, target, reason) => {
      const { host, button } = await render(actor, target);
      expect(host.querySelector('.aside-panel')?.textContent).toContain(reason);
      for (const name of [
        'Désactiver le compte',
        'Supprimer le compte',
        'Enregistrer les permissions',
      ]) {
        expect(button(name)).toBeUndefined();
      }
      expect(host.querySelectorAll('input[type="checkbox"]')).toHaveLength(0);
    },
  );

  it('saves the permissions, keeping those the actor cannot touch', async () => {
    const target = testSummary({ permissions: ['reservations.view', 'reservations.manage'] });
    const { host, button, settle } = await render(MANAGER, target);
    const box = (id: string) => host.querySelector<HTMLInputElement>(`#user-permission-${id}`);
    expect(box('reservations-manage')?.disabled).toBe(true);
    expect(box('reservations-manage')?.checked).toBe(true);
    expect(button('Enregistrer les permissions')?.disabled).toBe(true);
    box('reservations-view')?.click();
    box('messages-read')?.click();
    await settle();
    api.updatePermissions.mockResolvedValue(
      testSummary({ permissions: ['reservations.manage', 'messages.read'] }),
    );
    button('Enregistrer les permissions')?.click();
    await settle();
    expect(api.updatePermissions).toHaveBeenCalledWith(7, ['reservations.manage', 'messages.read']);
    expect(TestBed.inject(ToastService).message()?.text).toBe('Permissions enregistrées');
  });

  it('translates a refusal and reloads the profile and the page', async () => {
    const { host, button, settle } = await render(MANAGER, testSummary({ permissions: [] }));
    host.querySelector<HTMLInputElement>('#user-permission-messages-read')?.click();
    await settle();
    api.updatePermissions.mockRejectedValue(new ApiError(403, 'CANNOT_GRANT_PERMISSION'));
    button('Enregistrer les permissions')?.click();
    await settle();
    expect(host.querySelector('.permissions [role="alert"]')?.textContent?.trim()).toBe(
      'Vous ne pouvez pas donner une permission que vous n’avez pas.',
    );
    expect(session.reloadProfile).toHaveBeenCalled();
    expect(api.get).toHaveBeenCalledTimes(2);
  });

  it('shows the real state of a box that became greyed', async () => {
    const target = testSummary({ permissions: ['messages.read'] });
    const { host, settle } = await render(MANAGER, target);
    const box = () => host.querySelector<HTMLInputElement>('#user-permission-messages-read');
    box()?.click();
    await settle();
    expect(box()?.checked).toBe(false);
    // L'acteur perd « Lire les messages » : la case grisée montre de nouveau la permission gardée.
    session.user.set(testUser({ id: 1, permissions: ['users.manage'] as PermissionCode[] }));
    await settle();
    expect(box()?.disabled).toBe(true);
    expect(box()?.checked).toBe(true);
  });

  it('disables after confirmation', async () => {
    const { host, button, settle } = await render(SUPERADMIN, testSummary());
    button('Désactiver le compte')?.click();
    await settle();
    const dialog = host.querySelector('dialog[open]');
    expect(dialog?.textContent).toContain('Désactiver Fatou Ba ?');
    expect(api.disable).not.toHaveBeenCalled();
    api.disable.mockResolvedValue(testSummary({ status: 'DISABLED' }));
    dialog?.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
    await settle();
    expect(api.disable).toHaveBeenCalledWith(7);
    expect(host.querySelector('dialog[open]')).toBeNull();
    expect(button('Réactiver le compte')).toBeDefined();
  });

  it('deletes after confirmation, then goes back to the list', async () => {
    const { host, button, settle } = await render(SUPERADMIN, testSummary({ status: 'INVITED' }));
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    button('Supprimer le compte')?.click();
    await settle();
    const dialog = host.querySelector('dialog[open]');
    expect(dialog?.textContent).toContain("L'invitation est annulée");
    dialog?.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
    await settle();
    expect(api.remove).toHaveBeenCalledWith(7);
    expect(navigate).toHaveBeenCalledWith('/users');
  });

  it('transfers the superadmin role with the password, and keeps the window on a wrong one', async () => {
    const { host, button, settle } = await render(SUPERADMIN, testSummary());
    button('Transférer le rôle de superadmin')?.click();
    await settle();
    const dialog = () => host.querySelector('dialog[open]');
    const submit = () =>
      dialog()?.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
    submit();
    await settle();
    expect(dialog()?.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
      'Indiquez votre mot de passe.',
    );
    const password = host.querySelector<HTMLInputElement>('#transfer-password');
    if (!password) throw new Error('Missing password');
    password.value = 'mauvais-mot-de-passe';
    password.dispatchEvent(new Event('input'));
    api.transferSuperadmin.mockRejectedValueOnce(new ApiError(401, 'INVALID_CURRENT_PASSWORD'));
    submit();
    await settle();
    expect(dialog()?.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
      'Le mot de passe actuel est incorrect.',
    );
    password.value = 'bon-mot-de-passe';
    password.dispatchEvent(new Event('input'));
    api.transferSuperadmin.mockResolvedValue({
      previousSuperadmin: SUPERADMIN,
      newSuperadmin: testSummary({ isSuperadmin: true }),
    });
    api.get.mockResolvedValue(testSummary({ isSuperadmin: true, canManage: false }));
    submit();
    await settle();
    expect(api.transferSuperadmin).toHaveBeenLastCalledWith(7, 'bon-mot-de-passe');
    expect(session.reloadProfile).toHaveBeenCalled();
    expect(dialog()).toBeNull();
    expect(TestBed.inject(ToastService).message()?.text).toBe('Fatou Ba est maintenant superadmin');
  });

  it('says when the person does not exist', async () => {
    const { host } = await render(SUPERADMIN, new ApiError(404, 'USER_NOT_FOUND'));
    expect(host.querySelector('h1')?.textContent).toContain('Utilisateur introuvable');
    expect(host.querySelectorAll('button')).toHaveLength(0);
  });
});
