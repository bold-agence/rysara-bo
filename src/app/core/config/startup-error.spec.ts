import { showStartupError } from './startup-error';

describe('showStartupError', () => {
  it('replaces the page with a French alert, without HTML injection', () => {
    const doc = document.implementation.createHTMLDocument('test');
    doc.body.innerHTML = '<ry-root></ry-root>';
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    showStartupError(new Error('<img src=x onerror=alert(1)>'), doc);

    const alert = doc.querySelector('[role="alert"]');
    expect(alert?.querySelector('h1')?.textContent).toBe('Le back-office ne peut pas démarrer.');
    expect(doc.querySelector('ry-root')).toBeNull();
    expect(doc.querySelector('img')).toBeNull();
  });
});
