import { TEST_ICONS } from '../../testing/accommodations-fakes';
import { iconOptions } from './icon-options';

describe('iconOptions', () => {
  it('keeps only the icons with a safe drawing', () => {
    const options = iconOptions(TEST_ICONS);
    expect(options.map((option) => option.code)).toEqual(['star', 'wifi']);
    expect(options[1]?.shapes).toEqual([
      { kind: 'path', d: 'M2 9a15 15 0 0 1 20 0' },
      { kind: 'circle', cx: '12', cy: '19', r: '1' },
    ]);
  });
});
