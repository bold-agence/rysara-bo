import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { SessionService } from '../../core/auth/session.service';
import { ApiError } from '../../core/http/api-error';
import { LoginPageComponent } from './login-page.component';

describe('LoginPageComponent', () => {
  let login: ReturnType<typeof vi.fn>;
  let navigateByUrl: ReturnType<typeof vi.fn>;

  async function render() {
    login = vi.fn();
    TestBed.configureTestingModule({
      imports: [LoginPageComponent],
      providers: [provideRouter([]), { provide: SessionService, useValue: { login } }],
    });
    navigateByUrl = vi.fn().mockResolvedValue(true);
    TestBed.inject(Router).navigateByUrl = navigateByUrl as unknown as Router['navigateByUrl'];
    const fixture = TestBed.createComponent(LoginPageComponent);
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    const type = (selector: string, value: string) => {
      const input = host.querySelector<HTMLInputElement>(selector);
      if (!input) throw new Error(`Missing ${selector}`);
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };
    const submit = async () => {
      host.querySelector('form')?.dispatchEvent(new Event('submit'));
      await fixture.whenStable();
    };
    const alertText = () => host.querySelector('[role="alert"]')?.textContent?.trim() ?? null;
    return { fixture, host, type, submit, alertText };
  }

  it('looks like the template: title, fields, « Rester connecté », forgotten password link', async () => {
    const { host } = await render();
    expect(host.querySelector('h1')?.textContent).toContain('Connexion');
    expect(host.querySelector('#login-email')?.getAttribute('autocomplete')).toBe('username');
    expect(host.querySelector('#login-password')?.getAttribute('type')).toBe('password');
    expect(host.textContent).toContain('Rester connecté');
    expect(host.querySelector('a[href="/forgot-password"]')).not.toBeNull();
  });

  it('checks the e-mail and the password before calling the API', async () => {
    const { type, submit, alertText, host } = await render();
    await submit();
    expect(alertText()).toBe('Adresse e-mail invalide.');
    expect(host.querySelector('#login-email')?.classList).toContain('bad');
    type('#login-email', 'awa.diop@example.com');
    await submit();
    expect(alertText()).toBe('Indiquez votre mot de passe.');
    expect(login).not.toHaveBeenCalled();
  });

  it('signs in with « Rester connecté » and goes home', async () => {
    const { type, submit, host } = await render();
    login.mockResolvedValue(undefined);
    type('#login-email', '  awa.diop@example.com ');
    type('#login-password', 'secret-password');
    host.querySelector<HTMLInputElement>('input[type="checkbox"]')?.click();
    await submit();
    expect(login).toHaveBeenCalledWith('awa.diop@example.com', 'secret-password', true);
    expect(navigateByUrl).toHaveBeenCalledWith('/');
  });

  it('shows the API refusal in French', async () => {
    const { type, submit, alertText, fixture } = await render();
    login.mockRejectedValue(new ApiError(401, 'INVALID_CREDENTIALS'));
    type('#login-email', 'awa.diop@example.com');
    type('#login-password', 'wrong-password');
    await submit();
    await fixture.whenStable();
    expect(alertText()).toBe('E-mail ou mot de passe incorrect.');
  });
});
