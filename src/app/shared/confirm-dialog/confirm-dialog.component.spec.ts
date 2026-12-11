import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { polyfillDialog } from '../../testing/users-fakes';
import { ConfirmDialogComponent } from './confirm-dialog.component';

@Component({
  imports: [ConfirmDialogComponent],
  template: `
    <button type="button" id="opener" (click)="open.set(true)">Ouvrir</button>
    <ry-confirm-dialog
      dialogId="test-dialog"
      kicker="Accès au compte"
      heading="Supprimer Fatou Ba ?"
      confirmLabel="Supprimer définitivement"
      [open]="open()"
      [pending]="pending()"
      [error]="error()"
      [footer]="footer"
      [confirmDisabled]="confirmDisabled"
      (confirmed)="confirmed = confirmed + 1"
      (dismissed)="open.set(false)"
    >
      <p>Cette action ne peut pas être annulée.</p>
      @if (withField) {
        <input id="field" data-dialog-focus />
      }
    </ry-confirm-dialog>
    <main id="main" tabindex="-1"></main>
  `,
})
class HostComponent {
  readonly open = signal(false);
  readonly pending = signal(false);
  readonly error = signal<string | null>(null);
  confirmed = 0;
  withField = false;
  footer = true;
  confirmDisabled = false;
}

describe('ConfirmDialogComponent', () => {
  beforeAll(() => polyfillDialog());

  async function render(
    withField = false,
    options: { footer?: boolean; confirmDisabled?: boolean } = {},
  ) {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.withField = withField;
    fixture.componentInstance.footer = options.footer ?? true;
    fixture.componentInstance.confirmDisabled = options.confirmDisabled ?? false;
    document.body.appendChild(fixture.nativeElement);
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    const dialog = host.querySelector('dialog') as HTMLDialogElement;
    const opener = host.querySelector<HTMLButtonElement>('#opener') as HTMLButtonElement;
    const open = async () => {
      opener.focus();
      opener.click();
      await fixture.whenStable();
    };
    return { fixture, host, dialog, opener, open };
  }

  it('opens as a modal, focuses « Annuler », and gives the focus back when closed', async () => {
    const { dialog, opener, open, host, fixture } = await render();
    await open();
    expect(dialog.hasAttribute('open')).toBe(true);
    expect(dialog.getAttribute('aria-labelledby')).toBe('test-dialog-title');
    expect(document.activeElement?.textContent?.trim()).toBe('Annuler');
    host.querySelector<HTMLButtonElement>('.panel__close')?.click();
    await fixture.whenStable();
    expect(dialog.hasAttribute('open')).toBe(false);
    expect(document.activeElement).toBe(opener);
  });

  it('freezes the page behind while it is open, until it closes or disappears', async () => {
    const root = document.documentElement;
    const { open, host, fixture } = await render();
    expect(root.classList).not.toContain('is-scroll-locked');
    await open();
    expect(root.classList).toContain('is-scroll-locked');
    host.querySelector<HTMLButtonElement>('.panel__close')?.click();
    await fixture.whenStable();
    expect(root.classList).not.toContain('is-scroll-locked');
    // Fenêtre retirée par le parent pendant qu'elle est ouverte : le blocage est levé aussi.
    await open();
    fixture.destroy();
    expect(root.classList).not.toContain('is-scroll-locked');
  });

  it('focuses the field marked for it first', async () => {
    const { open } = await render(true);
    await open();
    expect(document.activeElement?.id).toBe('field');
  });

  it('confirms by the submit button, and asks the parent to close on Escape', async () => {
    const { dialog, open, host, fixture } = await render();
    await open();
    host.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
    expect(fixture.componentInstance.confirmed).toBe(1);
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    await fixture.whenStable();
    expect(fixture.componentInstance.open()).toBe(false);
  });

  it('cannot be confirmed twice or closed while the request runs, and shows the error', async () => {
    const { dialog, open, host, fixture } = await render();
    await open();
    fixture.componentInstance.pending.set(true);
    fixture.componentInstance.error.set('Le mot de passe actuel est incorrect.');
    await fixture.whenStable();
    expect(host.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(true);
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    await fixture.whenStable();
    expect(fixture.componentInstance.open()).toBe(true);
    expect(host.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
      'Le mot de passe actuel est incorrect.',
    );
  });

  it('greys the confirmation when there is nothing to save', async () => {
    const { host, open, fixture } = await render(false, { confirmDisabled: true });
    await open();
    const submit = host.querySelector<HTMLButtonElement>('button[type="submit"]');
    expect(submit?.disabled).toBe(true);
    host.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();
    expect(fixture.componentInstance.confirmed).toBe(0);
  });

  it('works as a read-only window without footer, focusing the close button', async () => {
    const { host, open } = await render(false, { footer: false });
    await open();
    expect(host.querySelector('.panel__foot')).toBeNull();
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Fermer');
  });
});
