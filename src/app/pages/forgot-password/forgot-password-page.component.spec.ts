import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthApi } from '../../core/auth/auth-api';
import { fakeAuthApi } from '../../testing/auth-fakes';
import { ForgotPasswordPageComponent } from './forgot-password-page.component';

describe('ForgotPasswordPageComponent', () => {
  async function render() {
    const api = fakeAuthApi();
    api.forgotPassword.mockResolvedValue(undefined as never);
    TestBed.configureTestingModule({
      imports: [ForgotPasswordPageComponent],
      providers: [provideRouter([]), { provide: AuthApi, useValue: api }],
    });
    const fixture = TestBed.createComponent(ForgotPasswordPageComponent);
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    const submit = async (email: string) => {
      const input = host.querySelector<HTMLInputElement>('#forgot-email');
      if (!input) throw new Error('Missing e-mail field');
      input.value = email;
      input.dispatchEvent(new Event('input'));
      const event = new Event('submit', { cancelable: true });
      host.querySelector('form')?.dispatchEvent(event);
      await fixture.whenStable();
      return event;
    };
    return { api, host, submit };
  }

  it('handles the form itself (no browser submission, which would reload the page)', async () => {
    const { submit } = await render();
    const event = await submit('mariama.sarr@example.com');
    expect(event.defaultPrevented).toBe(true);
  });

  it('sends the link and shows the same neutral message for any address', async () => {
    const { api, host, submit } = await render();
    await submit('  mariama.sarr@example.com ');
    expect(api.forgotPassword).toHaveBeenCalledWith('mariama.sarr@example.com');
    expect(host.querySelector('.sent')?.textContent).toContain(
      'Si un compte correspond à mariama.sarr@example.com',
    );
  });

  it('checks the address before calling the API', async () => {
    const { api, host, submit } = await render();
    await submit('pas-une-adresse');
    expect(api.forgotPassword).not.toHaveBeenCalled();
    expect(host.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
      'Adresse e-mail invalide.',
    );
  });
});
