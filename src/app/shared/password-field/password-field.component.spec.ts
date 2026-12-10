import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl } from '@angular/forms';
import { PasswordFieldComponent } from './password-field.component';

@Component({
  imports: [PasswordFieldComponent],
  template: `<ry-password-field [control]="control" label="Mot de passe" inputId="pwd" />`,
})
class HostComponent {
  readonly control = new FormControl('', { nonNullable: true });
}

describe('PasswordFieldComponent', () => {
  it('shows the eye only with a value, and hides the password again when emptied', async () => {
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    const input = host.querySelector<HTMLInputElement>('#pwd');
    const wrapper = host.querySelector('.pwd');
    const eye = host.querySelector<HTMLButtonElement>('.pwd__eye');
    if (!input || !wrapper || !eye) throw new Error('Missing elements');
    expect(host.querySelector('label')?.getAttribute('for')).toBe('pwd');
    expect(wrapper.classList).not.toContain('has-val');

    input.value = 'secret';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(wrapper.classList).toContain('has-val');

    eye.click();
    await fixture.whenStable();
    expect(input.type).toBe('text');
    expect(eye.getAttribute('aria-pressed')).toBe('true');
    expect(eye.getAttribute('aria-label')).toBe('Masquer le mot de passe');

    input.value = '';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(input.type).toBe('password');
  });
});
