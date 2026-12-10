import { REFRESH_LOCK_NAME, navigatorLock } from './refresh-lock';

describe('navigatorLock', () => {
  it('runs the task inside an exclusive navigator lock', async () => {
    const request = vi.fn((_name: string, _options: LockOptions, task: () => Promise<string>) =>
      task(),
    );
    const lock = navigatorLock({ request } as unknown as LockManager);
    await expect(lock.run(async () => 'done')).resolves.toBe('done');
    expect(request).toHaveBeenCalledWith(
      REFRESH_LOCK_NAME,
      { mode: 'exclusive' },
      expect.any(Function),
    );
  });

  it('runs the task directly without navigator.locks', async () => {
    await expect(navigatorLock(undefined).run(async () => 7)).resolves.toBe(7);
  });
});
