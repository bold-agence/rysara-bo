import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SessionService } from '../../core/auth/session.service';
import { ApiError } from '../../core/http/api-error';
import { UsersApi } from '../../core/users/users-api';
import { ToastService } from '../../core/ui/toast.service';
import { testUser } from '../../testing/auth-fakes';
import { fakeSession, fakeUsersApi, testSummary } from '../../testing/users-fakes';
import { UsersPageComponent } from './users-page.component';
import { PermissionCode } from '../../core/auth/permissions';

describe('UsersPageComponent', () => {
  const manager = testUser({
    id: 1,
    permissions: ['users.manage', 'reservations.view', 'messages.read'] as PermissionCode[],
  });
  let api: ReturnType<typeof fakeUsersApi>;

  async function render(actor = manager) {
    TestBed.configureTestingModule({
      imports: [UsersPageComponent],
      providers: [
        provideRouter([]),
        { provide: UsersApi, useValue: api },
        { provide: SessionService, useValue: fakeSession(actor) },
      ],
    });
    const fixture = TestBed.createComponent(UsersPageComponent);
    await fixture.whenStable();
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    const type = (selector: string, value: string) => {
      const input = host.querySelector<HTMLInputElement>(selector);
      if (!input) throw new Error(`Missing ${selector}`);
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };
    return { fixture, host, type };
  }

  beforeEach(() => {
    api = fakeUsersApi();
    api.list.mockResolvedValue([
      testSummary({
        id: 1,
        firstName: 'Awa',
        lastName: 'Diop',
        email: 'awa.diop@example.com',
        canManage: false,
        permissions: manager.permissions,
      }),
      testSummary({
        id: 2,
        firstName: 'Claire',
        lastName: 'Martin',
        email: 'claire.martin@example.com',
        isSuperadmin: true,
        canManage: false,
      }),
      testSummary({
        id: 7,
        status: 'INVITED',
        permissions: ['messages.read'],
        invitationExpiresAt: '2099-01-10T10:00:00Z',
      }),
    ]);
  });

  it('lists the team like the template: initial, name, e-mail, role, access, status', async () => {
    const { host } = await render();
    expect(host.querySelector('h1')?.textContent).toContain('Utilisateurs');
    const rows = [...host.querySelectorAll<HTMLAnchorElement>('a.user')];
    expect(rows.map((row) => row.getAttribute('href'))).toEqual([
      '/account',
      '/users/2',
      '/users/7',
    ]);
    expect(rows[0]?.textContent).toContain('· Vous');
    expect(rows[1]?.textContent).toContain('Superadmin');
    expect(rows[1]?.textContent).toContain('Toutes les permissions');
    expect(rows[2]?.querySelector('.user__initial')?.textContent).toBe('F');
    expect(rows[2]?.textContent).toContain('Invitation envoyée');
    expect(rows[2]?.textContent).toContain('Expire le 10 janv. 2099');
    expect(rows[2]?.textContent).toContain('Messages');
  });

  it('shows the invitation panel with the boxes greyed like the API rules', async () => {
    const { host } = await render();
    expect(host.querySelector('#invite-title')?.textContent).toBe('Inviter une personne');
    expect(
      host.querySelector<HTMLInputElement>('#invite-permission-reservations-view')?.disabled,
    ).toBe(false);
    expect(
      host.querySelector<HTMLInputElement>('#invite-permission-dashboard-view')?.disabled,
    ).toBe(true);
    expect(host.querySelector<HTMLInputElement>('#invite-permission-users-manage')?.disabled).toBe(
      true,
    );
    expect(host.textContent).toContain("Elle n'aura que les permissions cochées.");
  });

  it('shows an error instead of empty boxes when the catalogue cannot be loaded', async () => {
    api.permissions.mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR'));
    const { host, fixture } = await render();
    expect(host.querySelectorAll('input[type="checkbox"]')).toHaveLength(0);
    expect(host.querySelector('.invite__catalog-error [role="alert"]')?.textContent).toContain(
      "Les permissions n'ont pas pu être chargées.",
    );
    expect(host.querySelector<HTMLButtonElement>('.invite__submit')?.disabled).toBe(true);
    host.querySelector<HTMLButtonElement>('.invite__retry')?.click();
    await fixture.whenStable();
    await fixture.whenStable();
    expect(host.querySelectorAll('input[type="checkbox"]').length).toBeGreaterThan(0);
  });

  it('checks the fields, then invites with only the permitted boxes', async () => {
    api.invite.mockResolvedValue(testUser({ id: 9 }));
    const { host, type, fixture } = await render();
    host.querySelector('form')?.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    expect(host.querySelector('.invite__error')?.textContent).toBe(
      'Certains champs sont à corriger.',
    );
    expect(host.querySelector('#invite-firstName-error')?.textContent).toBe('Indiquez le prénom.');
    expect(api.invite).not.toHaveBeenCalled();

    type('#invite-firstName', ' Mame ');
    type('#invite-lastName', 'Faye');
    type('#invite-email', 'mame.faye@example.com');
    host.querySelector<HTMLInputElement>('#invite-permission-reservations-view')?.click();
    await fixture.whenStable();
    host.querySelector('form')?.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    expect(api.invite).toHaveBeenCalledWith({
      firstName: 'Mame',
      lastName: 'Faye',
      email: 'mame.faye@example.com',
      permissions: ['reservations.view'],
    });
    expect(TestBed.inject(ToastService).message()?.text).toBe(
      'Invitation envoyée à mame.faye@example.com',
    );
    expect(api.list).toHaveBeenCalledTimes(2);
    expect(host.querySelector<HTMLInputElement>('#invite-firstName')?.value).toBe('');
  });

  it('translates the refusal of the API, under the right field', async () => {
    api.invite.mockRejectedValue(new ApiError(409, 'EMAIL_ALREADY_USED'));
    const { host, type, fixture } = await render();
    type('#invite-firstName', 'Mame');
    type('#invite-lastName', 'Faye');
    type('#invite-email', 'awa.diop@example.com');
    host.querySelector('form')?.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    expect(host.querySelector('#invite-email-error')?.textContent).toBe(
      'Une personne utilise déjà cette adresse e-mail.',
    );
  });

  it('shows the list error with « Réessayer »', async () => {
    api.list.mockRejectedValueOnce(new ApiError(500, 'INTERNAL_ERROR'));
    const { host, fixture } = await render();
    expect(host.querySelector('.team [role="alert"]')?.textContent).toContain(
      'erreur est survenue',
    );
    host.querySelector<HTMLButtonElement>('.team .lnk')?.click();
    await fixture.whenStable();
    expect(host.querySelectorAll('a.user')).toHaveLength(3);
  });
});
