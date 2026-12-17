import { ReservationSource, ReservationStatus } from './reservations.model';
import { ReservationAction, isActionAllowed, normalizeReference } from './reservation-rules';

const STATUSES: ReservationStatus[] = ['PENDING', 'CONFIRMED', 'DECLINED', 'CANCELLED', 'EXPIRED'];

function allowedStatuses(action: ReservationAction, source: ReservationSource): string[] {
  return STATUSES.filter((status) => isActionAllowed(action, { status, source }));
}

describe('reservation rules', () => {
  it('follows the rules of the API', () => {
    expect(allowedStatuses('confirm', 'WEBSITE')).toEqual(['PENDING']);
    expect(allowedStatuses('decline', 'PHONE')).toEqual(['PENDING']);
    expect(allowedStatuses('cancel', 'WEBSITE')).toEqual(['CONFIRMED']);
    expect(allowedStatuses('cancel', 'PHONE')).toEqual(['PENDING', 'CONFIRMED']);
    expect(allowedStatuses('resetToPending', 'WEBSITE')).toEqual([
      'CONFIRMED',
      'DECLINED',
      'CANCELLED',
    ]);
    expect(allowedStatuses('update', 'BOOKING')).toEqual(['PENDING', 'CONFIRMED']);
  });

  it('leaves no action on an expired request, except deleting a manual entry', () => {
    const actions: ReservationAction[] = [
      'confirm',
      'decline',
      'cancel',
      'resetToPending',
      'update',
    ];
    for (const source of ['WEBSITE', 'PHONE'] as const) {
      for (const action of actions) {
        expect(isActionAllowed(action, { status: 'EXPIRED', source })).toBe(false);
      }
    }
    expect(isActionAllowed('remove', { status: 'EXPIRED', source: 'PHONE' })).toBe(true);
    expect(isActionAllowed('remove', { status: 'EXPIRED', source: 'WEBSITE' })).toBe(false);
  });

  it('only deletes a manual entry', () => {
    expect(allowedStatuses('remove', 'WEBSITE')).toEqual([]);
    expect(allowedStatuses('remove', 'OTHER')).toEqual(STATUSES);
  });

  it('reads the reference of an address', () => {
    expect(normalizeReference('RY-0001')).toBe('RY-0001');
    expect(normalizeReference(' ry-0042 ')).toBe('RY-0042');
    expect(normalizeReference('RY-123456789')).toBe('RY-123456789');
    expect(normalizeReference('RY-001')).toBeNull();
    expect(normalizeReference('RY-0001; DROP')).toBeNull();
    expect(normalizeReference('../users')).toBeNull();
  });
});
