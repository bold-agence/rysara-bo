import { ApiError } from '../http/api-error';
import { fakeAccommodationsApi, testPhoto, testRoom } from '../../testing/accommodations-fakes';
import { toDraft } from './accommodation-draft';
import {
  failureFieldErrors,
  failureMessage,
  saveDraft,
  stockConflictMessage,
} from './accommodation-save';

describe('saveDraft', () => {
  it('sends each changed part by its route, in order', async () => {
    const api = fakeAccommodationsApi();
    const room = testRoom();
    const afterContent = testRoom({ introEn: 'A calm room.' });
    const afterPricing = testRoom({ introEn: 'A calm room.', stock: 3 });
    api.updateContent.mockResolvedValue(afterContent);
    api.updatePricing.mockResolvedValue(afterPricing);
    const saved = toDraft(room);
    const draft = {
      ...saved,
      content: { ...saved.content, introEn: 'A calm room.' },
      pricing: { ...saved.pricing, stock: '3' },
    };

    const outcome = await saveDraft(api, room, draft, ['pricing', 'content']);

    expect(api.updateContent).toHaveBeenCalledWith(1, { introEn: 'A calm room.' });
    expect(api.updatePricing).toHaveBeenCalledWith(1, { stock: 3 });
    expect(api.updateContent.mock.invocationCallOrder[0]).toBeLessThan(
      api.updatePricing.mock.invocationCallOrder[0] ?? 0,
    );
    expect(outcome.accommodation).toBe(afterPricing);
    expect(outcome.failures.size).toBe(0);
  });

  it('goes on after a refused part and reports it', async () => {
    const api = fakeAccommodationsApi();
    const room = testRoom();
    const refused = new ApiError(409, 'BELOW_CONFIRMED_RESERVATIONS', {}, [
      { night: '2026-12-20', requested: 1, confirmed: 3 },
    ]);
    api.updatePricing.mockRejectedValue(refused);
    const afterAmenities = testRoom({ amenities: [] });
    api.updateAmenities.mockResolvedValue(afterAmenities);
    const saved = toDraft(room);
    const draft = { ...saved, amenities: [], pricing: { ...saved.pricing, stock: '1' } };

    const outcome = await saveDraft(api, room, draft, ['amenities', 'pricing']);

    expect(api.updateAmenities).toHaveBeenCalledWith(1, []);
    expect(outcome.accommodation).toBe(afterAmenities);
    expect([...outcome.failures.keys()]).toEqual(['pricing']);
    expect(outcome.failures.get('pricing')?.error).toBe(refused);
  });

  it('stops the photo requests at the first refusal, with the photo in cause', async () => {
    const api = fakeAccommodationsApi();
    const room = testRoom();
    const afterRemove = testRoom({ photos: [testPhoto(10, { isCover: true }), testPhoto(11)] });
    api.removePhoto.mockResolvedValue(afterRemove);
    api.updatePhoto.mockRejectedValue(
      new ApiError(400, 'VALIDATION_FAILED', { altFr: 'TOO_LONG' }),
    );
    const saved = toDraft(room);
    const draft = {
      ...saved,
      photos: [saved.photos[1], saved.photos[0]].flatMap((photo) =>
        photo ? [{ ...photo, altFr: 'Texte' }] : [],
      ),
    };

    const outcome = await saveDraft(api, room, draft, ['photos']);

    expect(api.removePhoto).toHaveBeenCalledWith(1, 12);
    expect(api.updatePhoto).toHaveBeenCalledTimes(1);
    expect(api.reorderPhotos).not.toHaveBeenCalled();
    expect(outcome.accommodation).toBe(afterRemove);
    const failure = outcome.failures.get('photos');
    expect(failure?.photoId).toBe(11);
    expect(failure && failureFieldErrors('photos', failure)).toEqual({
      'photos.11.altFr': 'TOO_LONG',
    });
  });

  it('sends nothing for a part whose changes are only spaces', async () => {
    const api = fakeAccommodationsApi();
    const room = testRoom();
    const saved = toDraft(room);
    const draft = { ...saved, content: { ...saved.content, nameFr: 'Chambre Jardin ' } };
    const outcome = await saveDraft(api, room, draft, ['content']);
    expect(api.updateContent).not.toHaveBeenCalled();
    expect(outcome.accommodation).toBe(room);
  });
});

describe('failure messages', () => {
  it('explains each refusal in French', () => {
    expect(failureMessage('photos', { error: new ApiError(409, 'ACCOMMODATION_INCOMPLETE') })).toBe(
      'Un hébergement en ligne garde au moins une photo : masquez-le avant de retirer la dernière.',
    );
    expect(
      failureMessage('content', {
        error: new ApiError(400, 'VALIDATION_FAILED', { nameFr: 'REQUIRED' }),
      }),
    ).toBe('Vérifiez les champs signalés.');
    expect(failureMessage('pricing', { error: new ApiError(0, 'NETWORK_ERROR') })).toContain(
      'Le serveur ne répond pas',
    );
  });

  it('lists the nights that block a lower stock', () => {
    const night = (day: number, confirmed: number) => ({
      night: `2026-12-${day}`,
      requested: 1,
      confirmed,
    });
    expect(stockConflictMessage([night(20, 3)])).toBe(
      'Stock trop bas : des réservations confirmées occupent déjà 3 chambres le dim. 20 déc. 2026.',
    );
    expect(
      stockConflictMessage([night(20, 2), night(21, 2), night(22, 2), night(23, 2), night(24, 2)]),
    ).toContain('et 2 autres nuits.');
    expect(stockConflictMessage([])).toBe(
      'Impossible : des réservations confirmées occupent déjà ces chambres.',
    );
  });
});
