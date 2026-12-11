import { ActivatedRouteSnapshot, RouterStateSnapshot } from '@angular/router';
import { unsavedChangesGuard } from './unsaved-changes.guard';

describe('unsavedChangesGuard', () => {
  const route = {} as ActivatedRouteSnapshot;
  const state = {} as RouterStateSnapshot;

  it('lets the screen decide whether it can be left', async () => {
    expect(unsavedChangesGuard({ canLeave: () => true }, route, state, state)).toBe(true);
    const answer = unsavedChangesGuard(
      { canLeave: () => Promise.resolve(false) },
      route,
      state,
      state,
    );
    expect(await answer).toBe(false);
  });
});
