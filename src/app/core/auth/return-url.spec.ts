import { safeReturnUrl } from './return-url';

describe('safeReturnUrl', () => {
  it('keeps a back-office path with its query string', () => {
    expect(safeReturnUrl('/reservations/RY-0001')).toBe('/reservations/RY-0001');
    expect(safeReturnUrl('/messages?filter=unread')).toBe('/messages?filter=unread');
  });

  it('refuses other sites, absolute addresses and public pages', () => {
    for (const value of [
      '//evil.example.com',
      '/\\evil.example.com',
      'https://evil.example.com',
      'javascript:alert(1)',
      '/login',
      '/login?returnUrl=/x',
      '/reset-password?token=abc',
      null,
      42,
    ]) {
      expect(safeReturnUrl(value)).toBe('/');
    }
  });
});
