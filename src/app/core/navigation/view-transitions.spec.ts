import { ActivatedRouteSnapshot, Route } from '@angular/router';
import { VIEW_TRANSITIONS, shouldAnimate } from './view-transitions';

/** Arbre de routes minimal : racine → cadre → écran. */
function at(screen: Route): ActivatedRouteSnapshot {
  const leaf = { routeConfig: screen, firstChild: null } as unknown as ActivatedRouteSnapshot;
  const shell = {
    routeConfig: { path: '' },
    firstChild: leaf,
  } as unknown as ActivatedRouteSnapshot;
  return { routeConfig: null, firstChild: shell } as unknown as ActivatedRouteSnapshot;
}

function mockReducedMotion(reduce: boolean) {
  return vi
    .spyOn(window, 'matchMedia')
    .mockImplementation(
      (query: string) => ({ matches: reduce && query.includes('reduce') }) as MediaQueryList,
    );
}

describe('view transitions between screens', () => {
  const reservations: Route = { path: 'reservations' };
  const reservation: Route = { path: 'reservations/:reference' };
  const messages: Route = { path: 'messages' };

  beforeEach(() => {
    window.matchMedia ??= (() => ({ matches: false })) as unknown as typeof window.matchMedia;
  });

  afterEach(() => vi.restoreAllMocks());

  it('cross-fades from one screen to another', () => {
    mockReducedMotion(false);
    expect(shouldAnimate({ from: at(reservations), to: at(messages) })).toBe(true);
    expect(shouldAnimate({ from: at(reservations), to: at(reservation) })).toBe(true);
  });

  it('never animates on the same screen: tab, search, filter, page, next record', () => {
    mockReducedMotion(false);
    expect(shouldAnimate({ from: at(reservations), to: at(reservations) })).toBe(false);
    expect(shouldAnimate({ from: at(reservation), to: at(reservation) })).toBe(false);
  });

  it('never animates when the system asks for reduced motion', () => {
    mockReducedMotion(true);
    expect(shouldAnimate({ from: at(reservations), to: at(messages) })).toBe(false);
  });

  it('skips the transition it should not play, and the first one', () => {
    mockReducedMotion(false);
    expect(VIEW_TRANSITIONS.skipInitialTransition).toBe(true);
    const transition = { skipTransition: vi.fn() } as unknown as ViewTransition;
    VIEW_TRANSITIONS.onViewTransitionCreated?.({
      transition,
      from: at(messages),
      to: at(messages),
    });
    expect(transition.skipTransition).toHaveBeenCalledTimes(1);
    VIEW_TRANSITIONS.onViewTransitionCreated?.({
      transition,
      from: at(reservations),
      to: at(messages),
    });
    expect(transition.skipTransition).toHaveBeenCalledTimes(1);
  });
});
