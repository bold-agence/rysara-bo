import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { SessionService } from '../../core/auth/session.service';
import { RuntimeConfigService } from '../../core/config/runtime-config.service';
import { ApiError } from '../../core/http/api-error';
import { BadgesService } from '../../core/navigation/badges.service';
import { ReservationListStateService } from '../../core/reservations/reservation-list-state.service';
import { ReservationsApi } from '../../core/reservations/reservations-api';
import { ReservationDetail } from '../../core/reservations/reservations.model';
import { ToastService } from '../../core/ui/toast.service';
import {
  fakeBadges,
  fakeReservationSession,
  fakeReservationsApi,
  testDetail,
  testPreview,
} from '../../testing/reservations-fakes';
import { polyfillDialog } from '../../testing/users-fakes';
import { ReservationDetailPageComponent } from './reservation-detail-page.component';

@Component({ template: 'Liste' })
class ListStubComponent {}

describe('ReservationDetailPageComponent', () => {
  let api: ReturnType<typeof fakeReservationsApi>;
  let badges: ReturnType<typeof fakeBadges>;

  beforeAll(() => polyfillDialog());

  beforeEach(() => {
    api = fakeReservationsApi();
    badges = fakeBadges();
    api.confirmationPreview.mockResolvedValue(testPreview());
    api.declinePreview.mockImplementation((_reference, reason) =>
      Promise.resolve(testPreview({ subject: `Refus ${reason}` })),
    );
    api.cancellationPreview.mockResolvedValue(
      testPreview({ subject: 'Annulation de votre réservation RY-0001' }),
    );
  });

  async function render(
    reservation: ReservationDetail | ApiError = testDetail(),
    url = '/reservations/RY-0001',
    permissions = ['reservations.manage'],
    remembered?: Parameters<ReservationListStateService['remember']>[0],
  ) {
    if (reservation instanceof ApiError) {
      api.get.mockRejectedValue(reservation);
    } else {
      api.get.mockResolvedValue(reservation);
    }
    TestBed.configureTestingModule({
      providers: [
        provideRouter(
          [
            { path: 'reservations', component: ListStubComponent },
            { path: 'reservations/:reference', component: ReservationDetailPageComponent },
          ],
          withComponentInputBinding(),
        ),
        { provide: ReservationsApi, useValue: api },
        { provide: SessionService, useValue: fakeReservationSession(permissions) },
        { provide: BadgesService, useValue: badges },
        {
          provide: RuntimeConfigService,
          useValue: {
            config: { apiUrl: 'https://api.example.com/api', siteUrl: 'https://www.example.com' },
          },
        },
      ],
    });
    if (remembered) {
      TestBed.inject(ReservationListStateService).remember(remembered);
    }
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url);
    const settle = async () => {
      await harness.fixture.whenStable();
      await harness.fixture.whenStable();
    };
    await settle();
    const host = () => harness.routeNativeElement as HTMLElement;
    const button = (label: string) => {
      const found = [...host().querySelectorAll<HTMLButtonElement>('button')].find(
        (item) => item.textContent?.trim() === label,
      );
      if (!found) throw new Error(`Missing button ${label}`);
      return found;
    };
    const dialog = () => host().querySelector<HTMLDialogElement>('dialog[open]');
    const submit = async () => {
      dialog()?.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
      await settle();
      await settle();
    };
    const toast = vi.spyOn(TestBed.inject(ToastService), 'show');
    return { harness, host, button, dialog, submit, settle, toast };
  }

  it('opens the fiche of an e-mail link, even in lower case', async () => {
    const { host } = await render(testDetail(), '/reservations/ry-0001');
    expect(api.get).toHaveBeenCalledWith('RY-0001');
    expect(host().querySelector('h1')?.textContent).toBe('Aminata Diop');
    expect(host().textContent).toContain('RY-0001 · reçue le 8 déc.');
    expect(host().textContent).toContain('135 000 FCFA');
    expect(host().textContent).toContain('Confirmer le séjour');
  });

  it('shows the photo of the accommodation beside the stay, and nothing without one', async () => {
    const { host } = await render();
    const img = host().querySelector<HTMLImageElement>('.stay img.stay__img');
    expect(img?.getAttribute('src')).toBe(
      'https://www.example.com/assets/rooms/chambre-jardin.webp',
    );
    expect(img?.getAttribute('alt')).toBe('Chambre Jardin, lit double');
    TestBed.resetTestingModule();
    const base = testDetail();
    const without = await render(
      testDetail({ accommodation: { ...base.accommodation, photo: null } }),
    );
    expect(without.host().querySelector('.stay img')).toBeNull();
    expect(without.host().querySelector('.stay .detail__stay')).not.toBeNull();
  });

  it('says when the reservation does not exist', async () => {
    const missing = await render(new ApiError(404, 'RESERVATION_NOT_FOUND'));
    expect(missing.host().querySelector('h1')?.textContent).toContain('Réservation introuvable');
    TestBed.resetTestingModule();
    const invalid = await render(testDetail(), '/reservations/pas-une-reference');
    expect(api.get).toHaveBeenCalledTimes(1);
    expect(invalid.host().querySelector('h1')?.textContent).toContain('Réservation introuvable');
  });

  it('shows the position in the last list and its way back', async () => {
    const { host } = await render(testDetail(), undefined, undefined, {
      references: ['RY-0000', 'RY-0001', 'RY-0002'],
      params: { status: 'PENDING' },
    });
    expect(host().querySelector('.topbar__position')?.textContent).toBe('2 / 3');
    expect(host().querySelector('[aria-label="Réservation suivante"]')?.getAttribute('href')).toBe(
      '/reservations/RY-0002',
    );
    expect(host().querySelector('.topbar a.lnk')?.getAttribute('href')).toBe(
      '/reservations?status=PENDING',
    );
  });

  it('is read-only without reservations.manage', async () => {
    const { host } = await render(testDetail(), undefined, ['reservations.view']);
    expect(host().textContent).toContain('Lecture seule');
    expect(host().querySelector('.decision button')).toBeNull();
    expect(host().querySelector('#note')).toBeNull();
  });

  it('opens the confirmation window from « ?action=confirm », then drops it from the address', async () => {
    const { dialog, harness, settle } = await render(
      testDetail(),
      '/reservations/RY-0001?action=confirm',
    );
    await settle();
    expect(dialog()).not.toBeNull();
    expect(api.confirmationPreview).toHaveBeenCalledWith('RY-0001');
    expect(TestBed.inject(Router).url).toBe('/reservations/RY-0001');
    expect(harness.routeNativeElement?.textContent).toContain('Aminata Diop');
  });

  it('ignores « ?action=confirm » for a handled request or without reservations.manage', async () => {
    const handled = await render(
      testDetail({ status: 'CONFIRMED' }),
      '/reservations/RY-0001?action=confirm',
    );
    await handled.settle();
    expect(handled.dialog()).toBeNull();
    expect(TestBed.inject(Router).url).toBe('/reservations/RY-0001');
    TestBed.resetTestingModule();
    const readOnly = await render(testDetail(), '/reservations/RY-0001?action=confirm', [
      'reservations.view',
    ]);
    await readOnly.settle();
    expect(readOnly.dialog()).toBeNull();
    expect(api.confirmationPreview).not.toHaveBeenCalled();
  });

  it('confirms with the e-mail read and edited before sending', async () => {
    const { button, dialog, submit, host, settle, toast } = await render();
    button('Confirmer le séjour').click();
    await settle();
    expect(api.confirmationPreview).toHaveBeenCalledWith('RY-0001');
    expect(dialog()?.textContent).toContain('aminata.diop@example.com');
    expect(host().querySelector<HTMLInputElement>('#mail-send')?.checked).toBe(true);
    expect(host().querySelector<HTMLInputElement>('#mail-subject')?.value).toBe(
      'Votre réservation RY-0001 est confirmée',
    );
    const body = host().querySelector<HTMLTextAreaElement>('#mail-body')!;
    body.value = 'Bonjour Aminata, à bientôt.';
    body.dispatchEvent(new Event('input'));
    api.confirm.mockResolvedValue({ ...testDetail({ status: 'CONFIRMED' }), emailSent: true });
    await submit();
    expect(api.confirm).toHaveBeenCalledWith('RY-0001', {
      sendEmail: true,
      subject: 'Votre réservation RY-0001 est confirmée',
      body: 'Bonjour Aminata, à bientôt.',
    });
    expect(toast).toHaveBeenCalledWith('Réservation confirmée · e-mail envoyé au client');
    expect(badges.load).toHaveBeenCalled();
    expect(dialog()).toBeNull();
    expect(host().textContent).toContain('Séjour confirmé');
  });

  it('warns when the e-mail did not leave', async () => {
    const { button, submit, host, settle } = await render();
    button('Confirmer le séjour').click();
    await settle();
    api.confirm.mockResolvedValue({ ...testDetail({ status: 'CONFIRMED' }), emailSent: false });
    await submit();
    expect(host().querySelector('.banner--notice')?.textContent).toContain(
      "L'e-mail n'est pas parti : prévenez le client autrement.",
    );
  });

  it('declines with the reason, the preview following the reason', async () => {
    const { button, submit, host, settle, dialog } = await render();
    button('Refuser').click();
    await settle();
    expect(api.declinePreview).toHaveBeenLastCalledWith('RY-0001', 'FULLY_BOOKED');
    const reason = host().querySelector<HTMLSelectElement>('#decline-reason')!;
    reason.value = 'CAPACITY_EXCEEDED';
    reason.dispatchEvent(new Event('change'));
    await settle();
    expect(api.declinePreview).toHaveBeenLastCalledWith('RY-0001', 'CAPACITY_EXCEEDED');
    expect(host().querySelector<HTMLInputElement>('#mail-subject')?.value).toBe(
      'Refus CAPACITY_EXCEEDED',
    );
    const send = host().querySelector<HTMLInputElement>('#mail-send')!;
    send.click();
    await settle();
    expect(dialog()?.querySelector('button[type="submit"]')?.textContent).toContain(
      'Refuser sans e-mail',
    );
    api.decline.mockResolvedValue({ ...testDetail({ status: 'DECLINED' }), emailSent: false });
    await submit();
    expect(api.decline).toHaveBeenCalledWith('RY-0001', 'CAPACITY_EXCEEDED', { sendEmail: false });
  });

  it('declines a pending manual entry too, the e-mail unchecked by default', async () => {
    const manual = testDetail({ source: 'PHONE', sourceLabel: 'Téléphone' });
    const { button, submit, host, settle, dialog } = await render(manual);
    button('Refuser').click();
    await settle();
    expect(dialog()?.querySelector('h2')?.textContent).toContain('Refuser la réservation de');
    expect(api.declinePreview).toHaveBeenLastCalledWith('RY-0001', 'FULLY_BOOKED');
    const send = host().querySelector<HTMLInputElement>('#mail-send')!;
    expect(send.checked).toBe(false);
    expect(host().querySelector('#mail-subject')).toBeNull();
    send.click();
    await settle();
    const subject = host().querySelector<HTMLInputElement>('#mail-subject')!;
    subject.value = 'Votre réservation';
    subject.dispatchEvent(new Event('input'));
    api.decline.mockResolvedValue({ ...testDetail({ status: 'DECLINED' }), emailSent: true });
    await submit();
    expect(api.decline).toHaveBeenCalledWith(
      'RY-0001',
      'FULLY_BOOKED',
      expect.objectContaining({ sendEmail: true, subject: 'Votre réservation' }),
    );
  });

  it('cancels a website stay with the e-mail read and edited before sending', async () => {
    const { button, dialog, host, submit, toast, settle } = await render(
      testDetail({ status: 'CONFIRMED' }),
    );
    button('Annuler le séjour').click();
    await settle();
    expect(api.cancellationPreview).toHaveBeenCalledWith('RY-0001');
    expect(dialog()?.textContent).toContain('Les dates redeviennent libres');
    expect(host().querySelector<HTMLInputElement>('#mail-send')?.checked).toBe(true);
    expect(host().querySelector<HTMLInputElement>('#mail-subject')?.value).toBe(
      'Annulation de votre réservation RY-0001',
    );
    const submitButton = dialog()?.querySelector('button[type="submit"]');
    expect(submitButton?.textContent?.trim()).toBe('Annuler le séjour et envoyer');
    const subject = host().querySelector<HTMLInputElement>('#mail-subject')!;
    subject.value = 'Annulation de votre séjour';
    subject.dispatchEvent(new Event('input'));
    api.cancel.mockResolvedValue({ ...testDetail({ status: 'CANCELLED' }), emailSent: true });
    await submit();
    expect(api.cancel).toHaveBeenCalledWith('RY-0001', {
      sendEmail: true,
      subject: 'Annulation de votre séjour',
      body: 'Bonjour Aminata,\n\nVotre séjour est confirmé.',
    });
    expect(toast).toHaveBeenCalledWith('Séjour annulé · dates libérées · e-mail envoyé au client');
  });

  it('cancels a manual entry without e-mail by default', async () => {
    const manual = testDetail({ source: 'PHONE', sourceLabel: 'Téléphone' });
    const { button, dialog, host, submit, toast, settle } = await render(manual);
    button('Annuler').click();
    await settle();
    expect(host().querySelector<HTMLInputElement>('#mail-send')?.checked).toBe(false);
    expect(host().querySelector('#mail-subject')).toBeNull();
    expect(dialog()?.querySelector('button[type="submit"]')?.textContent?.trim()).toBe(
      'Annuler le séjour sans e-mail',
    );
    api.cancel.mockResolvedValue({
      ...testDetail({ ...manual, status: 'CANCELLED' }),
      emailSent: false,
    });
    await submit();
    expect(api.cancel).toHaveBeenCalledWith('RY-0001', { sendEmail: false });
    expect(toast).toHaveBeenCalledWith('Séjour annulé · dates libérées');
    expect(host().querySelector('.banner--notice')).toBeNull();
  });

  it('says when the client of a cancelled stay has no e-mail', async () => {
    api.cancellationPreview.mockResolvedValue(testPreview({ to: null, canSend: false }));
    const { button, dialog, host, submit, settle } = await render(
      testDetail({ status: 'CONFIRMED' }),
    );
    button('Annuler le séjour').click();
    await settle();
    expect(dialog()?.textContent).toContain("Pas d'adresse e-mail");
    expect(dialog()?.textContent).toContain(
      "Le client n'a pas d'adresse e-mail : aucun e-mail ne partira.",
    );
    expect(host().querySelector('#mail-send')).toBeNull();
    api.cancel.mockResolvedValue({ ...testDetail({ status: 'CANCELLED' }), emailSent: false });
    await submit();
    expect(api.cancel).toHaveBeenCalledWith('RY-0001', { sendEmail: false });
  });

  it('warns when the cancellation e-mail did not leave', async () => {
    const { button, submit, host, settle } = await render(testDetail({ status: 'CONFIRMED' }));
    button('Annuler le séjour').click();
    await settle();
    api.cancel.mockResolvedValue({ ...testDetail({ status: 'CANCELLED' }), emailSent: false });
    await submit();
    expect(host().querySelector('.banner--notice')?.textContent).toBe(
      "Séjour annulé · dates libérées. L'e-mail n'est pas parti : prévenez le client autrement.",
    );
  });

  it('shows an expired request without any action, the note still editable', async () => {
    const expired = testDetail({ status: 'EXPIRED' });
    const { host, button, settle, toast } = await render(expired);
    const decision = host().querySelector('.decision')!;
    expect(decision.textContent).toContain('Demande expirée : le séjour est passé sans réponse.');
    // Aucun bouton d'action ; « Écrire au client » reste (s'excuser, proposer d'autres dates).
    expect(decision.querySelectorAll('button')).toHaveLength(0);
    const links = [...decision.querySelectorAll('a')];
    expect(links.map((link) => link.textContent?.trim())).toEqual(['Écrire au client']);
    expect(links[0]?.getAttribute('href')).toBe('mailto:aminata.diop@example.com');
    expect(host().querySelector('.detail__meta .badge')?.className).toBe('badge badge--expired');
    expect(host().querySelector('.detail__meta .badge')?.textContent).toBe('Expirée');
    expect(host().textContent).not.toContain('Modifier les services');
    const note = host().querySelector<HTMLTextAreaElement>('#note')!;
    note.value = 'Client injoignable';
    note.dispatchEvent(new Event('input'));
    await settle();
    api.updateNote.mockResolvedValue({ ...expired, internalNote: 'Client injoignable' });
    button('Enregistrer la note').click();
    await settle();
    expect(api.updateNote).toHaveBeenCalledWith('RY-0001', 'Client injoignable');
    expect(toast).toHaveBeenCalledWith('Note enregistrée');
  });

  it('still deletes an expired manual entry, like the API', async () => {
    const { host } = await render(
      testDetail({ status: 'EXPIRED', source: 'PHONE', sourceLabel: 'Téléphone' }),
    );
    const buttons = [...host().querySelectorAll('.decision button')].map((item) =>
      item.textContent?.trim(),
    );
    expect(buttons).toEqual(['Supprimer']);
  });

  it('explains a refusal on a request that expired in the meantime', async () => {
    const { button, submit, host, settle, dialog } = await render();
    button('Confirmer le séjour').click();
    await settle();
    api.confirm.mockRejectedValue(new ApiError(409, 'INVALID_RESERVATION_STATUS'));
    api.get.mockResolvedValue(testDetail({ status: 'EXPIRED' }));
    await submit();
    expect(dialog()).toBeNull();
    expect(host().querySelector('.banner')?.textContent).toBe(
      'Cette demande a expiré : le séjour est passé sans réponse. Elle ne peut plus être confirmée, refusée, annulée ni modifiée ; seule la note interne reste modifiable.',
    );
    expect(host().querySelector('.decision')?.querySelectorAll('button')).toHaveLength(0);
  });

  it('keeps the general message for another status refusal', async () => {
    const { button, submit, host, settle } = await render(testDetail({ status: 'CONFIRMED' }));
    button('Remettre en « nouvelle »').click();
    await settle();
    api.resetToPending.mockRejectedValue(new ApiError(409, 'INVALID_RESERVATION_STATUS'));
    await submit();
    expect(host().querySelector('.banner')?.textContent).toBe(
      "Cette action n'est pas possible dans l'état actuel de la réservation (traitée entre-temps, ou demande expirée).",
    );
  });

  it('puts a handled request back to « nouvelle »', async () => {
    const { button, submit, toast, settle } = await render(testDetail({ status: 'DECLINED' }));
    button('Remettre en « nouvelle »').click();
    await settle();
    api.resetToPending.mockResolvedValue(testDetail());
    await submit();
    expect(api.resetToPending).toHaveBeenCalledWith('RY-0001');
    expect(toast).toHaveBeenCalledWith('Demande RY-0001 remise en « nouvelle »');
  });

  it('deletes a manual entry and goes back to the list', async () => {
    const manual = testDetail({ source: 'PHONE', sourceLabel: 'Téléphone' });
    const { button, submit, settle } = await render(manual);
    button('Supprimer').click();
    await settle();
    await submit();
    expect(api.remove).toHaveBeenCalledWith('RY-0001');
    expect(TestBed.inject(Router).url).toBe('/reservations');
  });

  it('shows the full nights of a refused confirmation and reloads the fiche', async () => {
    const { button, submit, host, settle, dialog } = await render();
    button('Confirmer le séjour').click();
    await settle();
    api.confirm.mockRejectedValue(
      new ApiError(409, 'NOT_ENOUGH_ROOMS', {}, [
        { accommodationId: 1, night: '2026-12-13', requested: 1, available: 0 },
      ]),
    );
    await submit();
    expect(dialog()).toBeNull();
    expect(host().querySelector('.banner')?.textContent).toContain('Nuits complètes : 13 déc.');
    expect(api.get).toHaveBeenCalledTimes(2);
  });

  it('keeps the e-mail window open to correct the text', async () => {
    const { button, submit, dialog, host, settle } = await render();
    button('Confirmer le séjour').click();
    await settle();
    api.confirm.mockRejectedValue(new ApiError(400, 'VALIDATION_FAILED', { body: 'REQUIRED' }));
    await submit();
    expect(dialog()).not.toBeNull();
    expect(host().querySelector('#mail-body-error')).not.toBeNull();
  });

  it('saves the internal note', async () => {
    const { host, button, settle, toast } = await render();
    const note = host().querySelector<HTMLTextAreaElement>('#note')!;
    note.value = '  Rappelée le 10/12  ';
    note.dispatchEvent(new Event('input'));
    await settle();
    api.updateNote.mockResolvedValue(testDetail({ internalNote: 'Rappelée le 10/12' }));
    button('Enregistrer la note').click();
    await settle();
    expect(api.updateNote).toHaveBeenCalledWith('RY-0001', 'Rappelée le 10/12');
    expect(toast).toHaveBeenCalledWith('Note enregistrée');
  });

  it('changes the services with the complete list', async () => {
    const confirmed = testDetail({ status: 'CONFIRMED' });
    const { host, button, settle, submit } = await render(confirmed);
    button('Modifier les services').click();
    await settle();
    const car = host().querySelector<HTMLInputElement>('#extra-CAR')!;
    car.click();
    await settle();
    const days = host().querySelector<HTMLInputElement>('#extra-days-CAR')!;
    days.value = '2';
    days.dispatchEvent(new Event('input'));
    expect(host().querySelector<HTMLInputElement>('#extras-send-email')?.checked).toBe(false);
    api.updateExtras.mockResolvedValue({ ...confirmed, emailSent: false });
    await submit();
    expect(api.updateExtras).toHaveBeenCalledWith('RY-0001', [{ code: 'CAR', days: 2 }], {
      sendEmail: false,
    });
  });

  it('adds a per-day service to a website request: days prefilled, no e-mail choice sent', async () => {
    // Cas signalé : demande du site en attente (RY-0001). L'API refuse `sendEmail` hors
    // réservation confirmée ; le back-office ne l'envoie donc pas.
    const { host, button, settle, submit, dialog } = await render();
    expect(host().textContent).toContain(
      'Une demande du site ne se supprime pas : refusez-la ou annulez-la.',
    );
    button('Modifier les services').click();
    await settle();
    host().querySelector<HTMLInputElement>('#extra-CAR')!.click();
    await settle();
    expect(host().querySelector<HTMLInputElement>('#extra-days-CAR')?.value).toBe('3');
    expect(host().querySelector('#extras-send-email')).toBeNull();

    api.updateExtras.mockRejectedValueOnce(
      new ApiError(400, 'VALIDATION_FAILED', { 'extras.0.days': 'TOO_LARGE' }),
    );
    await submit();
    expect(api.updateExtras).toHaveBeenLastCalledWith('RY-0001', [{ code: 'CAR', days: 3 }], {});
    expect(dialog()).not.toBeNull();
    expect(host().querySelector('#extra-error-CAR')?.textContent).toBe(
      'Jours : valeur trop grande.',
    );
    expect(host().querySelector('#extra-days-CAR')?.getAttribute('aria-invalid')).toBe('true');
    expect(dialog()?.querySelector('[role="alert"]')?.textContent).toContain(
      'Voiture avec chauffeur : jours : valeur trop grande.',
    );
    expect(dialog()?.textContent).not.toContain('Certains champs sont à corriger');

    const days = host().querySelector<HTMLInputElement>('#extra-days-CAR')!;
    days.value = '400';
    days.dispatchEvent(new Event('input'));
    await settle();
    expect(host().querySelector('#extra-error-CAR')).toBeNull();
    await submit();
    expect(host().querySelector('#extra-error-CAR')?.textContent).toContain('entre 1 et 366');
    expect(api.updateExtras).toHaveBeenCalledTimes(1);

    days.value = '2';
    days.dispatchEvent(new Event('input'));
    api.updateExtras.mockResolvedValueOnce({ ...testDetail(), emailSent: false });
    await submit();
    expect(api.updateExtras).toHaveBeenLastCalledWith('RY-0001', [{ code: 'CAR', days: 2 }], {});
    expect(dialog()).toBeNull();
  });

  it('names the refused e-mail field instead of « Certains champs sont à corriger »', async () => {
    const { button, settle, submit, dialog, host } = await render();
    button('Confirmer le séjour').click();
    await settle();
    api.confirm.mockRejectedValue(
      new ApiError(400, 'VALIDATION_FAILED', { sendEmail: 'NO_GUEST_EMAIL' }),
    );
    await submit();
    expect(host().querySelector('#mail-send-error')?.textContent).toContain("pas d'adresse");
    expect(dialog()?.textContent).not.toContain('Certains champs sont à corriger');
  });
});
