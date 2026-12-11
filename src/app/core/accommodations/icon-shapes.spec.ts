import { parseIconShapes } from './icon-shapes';

describe('parseIconShapes', () => {
  it('reads paths and circles of the icon catalogue', () => {
    expect(
      parseIconShapes('<path d="M4 20V5a1 1 0 0 1 1-1h9v16"/> <circle cx="11" cy="12" r=".6"/>'),
    ).toEqual([
      { kind: 'path', d: 'M4 20V5a1 1 0 0 1 1-1h9v16' },
      { kind: 'circle', cx: '11', cy: '12', r: '.6' },
    ]);
    expect(parseIconShapes('<path d="M3 4h18"></path>')).toEqual([{ kind: 'path', d: 'M3 4h18' }]);
  });

  it('rejects anything else: other elements, attributes, scripts, text', () => {
    for (const svg of [
      '<script>alert(1)</script>',
      '<path d="M0 0" onload="alert(1)"/>',
      '<path d="javascript:alert(1)"/>',
      '<image href="https://example.com/x.png"/>',
      '<circle cx="1" cy="1" r="url(#x)"/>',
      '<path d="M0 0"/>text',
      '<path d="M0 0"/><foreignObject></foreignObject>',
      '',
    ]) {
      expect(parseIconShapes(svg), svg).toBeNull();
    }
  });
});
