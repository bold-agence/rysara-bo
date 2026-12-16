import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { SessionService } from '../../core/auth/session.service';
import { ApiError } from '../../core/http/api-error';
import { UsersApi } from '../../core/users/users-api';
import { ToastService } from '../../core/ui/toast.service';
import { testUser } from '../../testing/auth-fakes';
import { fakeSession, fakeUsersApi, testSummary } from '../../testing/users-fakes';
import { UsersPageComponent, usersViewFromParams } from './users-page.component';
import { PermissionCode } from '../../core/auth/permissions';

describe('UsersPageComponent', () => {
  const manager = testUser({
    id: 1,
    permissions: ['users.manage', 'reservations.view', 'messages.read'] as PermissionCode[],
  });
  let api: ReturnType<typeof fakeUsersApi>;

  async function render(url = '/users', actor = manager) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'users', component: UsersPageComponent }]),
        { provide: UsersApi, useValue: api },
        { provide: SessionService, useValue: fakeSession(actor) },
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url);
    const fixture = harness.fixture;
    await fixture.whenStable();
    await fixture.whenStable();
    const host = harness.routeNativeElement as HTMLElement;
    const type = (selector: string, value: string) => {
      const input = host.querySelector<HTMLInputElement>(selector);
      if (!input) throw new Error(`Missing ${selector}`);
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };
    const router = TestBed.inject(Router);
    return { fixture, host, type, router };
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
    const { host } = await render('/users?vue=inviter');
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
    const { host, fixture } = await render('/users?vue=inviter');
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
    const { host, type, fixture, router } = await render('/users?vue=inviter');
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
    // Retour sur l'équipe, où la personne invitée apparaît.
    await vi.waitFor(() => expect(router.url).toBe('/users'));
    await fixture.whenStable();
    expect(host.querySelector('#invite-firstName')).toBeNull();
    expect(host.querySelectorAll('a.user')).toHaveLength(3);
  });

  it('translates the refusal of the API, under the right field', async () => {
    api.invite.mockRejectedValue(new ApiError(409, 'EMAIL_ALREADY_USED'));
    const { host, type, fixture } = await render('/users?vue=inviter');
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

  it('keeps the tab in the address', async () => {
    const { host, fixture, router } = await render();
    const tabs = [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    expect(tabs.map((tab) => tab.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      'Équipe 3',
      'Inviter une personne',
    ]);
    expect(tabs[0]?.getAttribute('aria-selected')).toBe('true');
    expect(host.querySelector('#invite-title')).toBeNull();
    tabs[1]?.click();
    await vi.waitFor(() => expect(router.url).toBe('/users?vue=inviter'));
    await fixture.whenStable();
    expect(host.querySelector('#invite-title')?.textContent).toBe('Inviter une personne');
    expect(host.querySelector('a.user')).toBeNull();
  });

  it('shows 10 people per page, with the shared pager', async () => {
    api.list.mockResolvedValue(
      Array.from({ length: 30 }, (_, index) =>
        testSummary({ id: index + 2, lastName: `Personne ${index + 2}`, canManage: false }),
      ),
    );
    const { host, fixture, router } = await render('/users?page=3');
    expect(host.querySelectorAll('a.user')).toHaveLength(10);
    expect(host.querySelector('.pager__range')?.textContent).toBe('21–30 sur 30 personnes');
    host.querySelector<HTMLButtonElement>('[aria-label="Page 1"]')?.click();
    // Page 1 : adresse sans « page ».
    await vi.waitFor(() => expect(router.url).toBe('/users'));
    await fixture.whenStable();
    expect(host.querySelectorAll('a.user')).toHaveLength(10);
  });

  it('reads the tab and the page of the address', () => {
    expect(usersViewFromParams({})).toEqual({ view: 'team', page: 1 });
    expect(usersViewFromParams({ vue: 'inviter' })).toEqual({ view: 'invite', page: 1 });
    expect(usersViewFromParams({ page: '3' })).toEqual({ view: 'team', page: 3 });
    expect(usersViewFromParams({ vue: 'autre', page: 'x' })).toEqual({ view: 'team', page: 1 });
    expect(usersViewFromParams({ page: '0' })).toEqual({ view: 'team', page: 1 });
  });
});
