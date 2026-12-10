import { isRuntimeConfig } from './runtime-config.model';

describe('isRuntimeConfig', () => {
  const valid = { apiUrl: 'https://api.example.com/api', siteUrl: 'https://www.example.com' };

  it('accepts absolute http(s) addresses without a trailing slash', () => {
    expect(isRuntimeConfig(valid)).toBe(true);
  });

  it('rejects anything else', () => {
    expect(isRuntimeConfig(null)).toBe(false);
    expect(isRuntimeConfig('config')).toBe(false);
    expect(isRuntimeConfig({ apiUrl: valid.apiUrl })).toBe(false);
    expect(isRuntimeConfig({ ...valid, apiUrl: '' })).toBe(false);
    expect(isRuntimeConfig({ ...valid, apiUrl: '/api' })).toBe(false);
    expect(isRuntimeConfig({ ...valid, siteUrl: 'https://www.example.com/' })).toBe(false);
    expect(isRuntimeConfig({ ...valid, apiUrl: 'ftp://api.example.com' })).toBe(false);
  });
});
