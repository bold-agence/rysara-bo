import { TestBed } from '@angular/core/testing';
import { ApiError } from '../http/api-error';
import { TEST_CATALOG, fakeUsersApi } from '../../testing/users-fakes';
import { bySize, groupByModule, moduleTitle } from './permission-catalog';
import { PermissionCatalogService } from './permission-catalog.service';
import { UsersApi } from './users-api';

describe('permission catalog', () => {
  it('groups the API catalogue by module, in the API order', () => {
    const groups = groupByModule(TEST_CATALOG);
    expect(groups.map((group) => [group.title, group.permissions.length])).toEqual([
      ['Tableau de bord', 1],
      ['Réservations', 2],
      ['Messages', 1],
      ['Équipe', 1],
    ]);
  });

  it('shows a module or a permission unknown to the back-office with what the API sends', () => {
    const groups = groupByModule([
      ...TEST_CATALOG,
      { code: 'spa.manage', module: 'spa', label: 'Gérer le spa' },
    ]);
    const last = groups.at(-1);
    expect(last?.title).toBe('spa');
    expect(last?.permissions).toEqual([
      { code: 'spa.manage', module: 'spa', label: 'Gérer le spa' },
    ]);
    expect(moduleTitle('toString')).toBe('toString');
  });

  describe('PermissionCatalogService', () => {
    let api: ReturnType<typeof fakeUsersApi>;

    beforeEach(() => {
      api = fakeUsersApi();
      TestBed.configureTestingModule({ providers: [{ provide: UsersApi, useValue: api }] });
    });

    it('loads the catalogue once, then keeps it in memory', async () => {
      const service = TestBed.inject(PermissionCatalogService);
      const [first, second] = await Promise.all([service.load(), service.load()]);
      await service.load();
      expect(first).toBe(second);
      expect(api.permissions).toHaveBeenCalledTimes(1);
    });

    it('asks again after a failure', async () => {
      api.permissions.mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR'));
      const service = TestBed.inject(PermissionCatalogService);
      await expect(service.load()).rejects.toThrow(ApiError);
      await expect(service.load()).resolves.toMatchObject({ permissions: TEST_CATALOG });
      expect(api.permissions).toHaveBeenCalledTimes(2);
    });
  });

  it('orders the groups by size, keeping the order of the API between equal sizes', () => {
    const permission = (module: string, index: number) => ({
      code: `${module}.p${index}`,
      module,
      label: `${module} ${index}`,
    });
    const catalog = [
      permission('dashboard', 1),
      permission('reservations', 1),
      permission('reservations', 2),
      permission('accommodations', 1),
      permission('accommodations', 2),
      permission('accommodations', 3),
      permission('extras', 1),
      permission('messages', 1),
      permission('messages', 2),
      permission('users', 1),
    ];
    expect(bySize(groupByModule(catalog)).map(({ module }) => module)).toEqual([
      'dashboard',
      'extras',
      'users',
      'reservations',
      'messages',
      'accommodations',
    ]);
  });
});
