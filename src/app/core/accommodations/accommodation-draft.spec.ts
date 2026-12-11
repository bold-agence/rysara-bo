import { testPhoto, testRoom, testStudio } from '../../testing/accommodations-fakes';
import {
  AccommodationDraft,
  PhotoDraft,
  amenitiesRequest,
  changedParts,
  contentRequest,
  digitsOnly,
  photoSteps,
  pricingRequest,
  rebaseDraft,
  toDraft,
  validateDraft,
} from './accommodation-draft';

function withContent(draft: AccommodationDraft, change: Partial<AccommodationDraft['content']>) {
  return { ...draft, content: { ...draft.content, ...change } };
}

function withPricing(draft: AccommodationDraft, change: Partial<AccommodationDraft['pricing']>) {
  return { ...draft, pricing: { ...draft.pricing, ...change } };
}

describe('accommodation draft', () => {
  it('copies the saved accommodation, cover first', () => {
    const room = testRoom({
      photos: [testPhoto(10), testPhoto(11, { isCover: true, altFr: 'Lit' }), testPhoto(12)],
    });
    const draft = toDraft(room);
    expect(draft.content.nameEn).toBe('Garden Room');
    expect(draft.content.surfaceArea).toBe('20');
    expect(draft.pricing.nightlyRate).toBe('132500');
    expect(draft.pricing.oneWeekRate).toBe('');
    expect(draft.photos.map((photo) => photo.id)).toEqual([11, 10, 12]);
    expect(draft.photos[0]?.altFr).toBe('Lit');
    expect(draft.amenities.map((amenity) => amenity.key)).toEqual(['a1', 'a2']);
    expect(changedParts(draft, toDraft(room))).toEqual([]);
  });

  it('lists the changed parts', () => {
    const saved = toDraft(testRoom());
    let draft = withContent(saved, { introEn: 'A calm room.' });
    draft = withPricing(draft, { stock: '3' });
    expect(changedParts(saved, draft)).toEqual(['content', 'pricing']);
    const photos = { ...saved, photos: [...saved.photos].reverse() };
    expect(changedParts(saved, photos)).toEqual(['photos']);
    const icon = {
      ...saved,
      amenities: saved.amenities.map((amenity) => ({ ...amenity, icon: 'star' })),
    };
    expect(changedParts(saved, icon)).toEqual(['amenities']);
  });

  it('keeps only the digits of a typed number', () => {
    expect(digitsOnly('132 500 FCFA')).toBe('132500');
  });

  it('checks the texts and the surface like the API', () => {
    const draft = withContent(toDraft(testRoom()), {
      nameEn: '  ',
      viewFr: 'x'.repeat(101),
      surfaceArea: '0',
    });
    expect(validateDraft(draft, 'ROOM', ['content'])).toEqual({
      nameEn: 'REQUIRED',
      viewFr: 'TOO_LONG',
      surfaceArea: 'TOO_SMALL',
    });
    // Une partie non envoyée n'est pas vérifiée.
    expect(validateDraft(draft, 'ROOM', ['pricing'])).toEqual({});
  });

  it('checks the prices of the category only', () => {
    const room = withPricing(toDraft(testRoom()), {
      nightlyRate: '',
      stock: '21',
      maxChildren: '0',
    });
    expect(validateDraft(room, 'ROOM', ['pricing'])).toEqual({
      nightlyRate: 'REQUIRED',
      stock: 'TOO_LARGE',
    });
    const studio = toDraft(testStudio());
    expect(validateDraft(studio, 'STUDIO', ['pricing'])).toEqual({});
    expect(
      validateDraft(withPricing(studio, { threeWeeksRate: '900000' }), 'STUDIO', ['pricing']),
    ).toEqual({ threeWeeksRate: 'RATES_NOT_INCREASING' });
    expect(
      validateDraft(withPricing(studio, { oneMonthRate: '100000001' }), 'STUDIO', ['pricing']),
    ).toEqual({ oneMonthRate: 'TOO_LARGE' });
  });

  it('checks the amenities and the alternative texts', () => {
    const saved = toDraft(testRoom());
    const draft: AccommodationDraft = {
      ...saved,
      amenities: [{ key: 'n1', labelFr: 'Lit', labelEn: '', icon: null }],
      photos: saved.photos.map((photo, index) =>
        index === 1 ? { ...photo, altEn: 'x'.repeat(256) } : photo,
      ),
    };
    expect(validateDraft(draft, 'ROOM', ['amenities', 'photos'])).toEqual({
      'amenities.0.labelEn': 'REQUIRED',
      'photos.11.altEn': 'TOO_LONG',
    });
    const many = {
      ...saved,
      amenities: Array.from({ length: 41 }, (_, index) => ({
        key: `n${index}`,
        labelFr: 'Lit',
        labelEn: 'Bed',
        icon: null,
      })),
    };
    expect(validateDraft(many, 'ROOM', ['amenities'])).toEqual({ amenities: 'TOO_MANY_ITEMS' });
  });

  it('sends only the changed texts, trimmed, and the surface', () => {
    const room = testRoom();
    const draft = withContent(toDraft(room), {
      nameFr: ' Chambre Jardin ',
      introEn: ' A calm room. ',
      surfaceArea: '22',
    });
    expect(contentRequest(room, draft)).toEqual({ introEn: 'A calm room.', surfaceArea: 22 });
    expect(contentRequest(room, toDraft(room))).toBeNull();
  });

  it('sends only the changed prices of the category', () => {
    const room = testRoom();
    expect(pricingRequest(room, withPricing(toDraft(room), { stock: '3' }))).toEqual({ stock: 3 });
    expect(pricingRequest(room, toDraft(room))).toBeNull();
    const studio = testStudio();
    expect(
      pricingRequest(
        studio,
        withPricing(toDraft(studio), { oneMonthRate: '1700000', maxAdults: '3' }),
      ),
    ).toEqual({ oneMonthRate: 1700000, maxAdults: 3 });
  });

  it('sends the whole amenity list, trimmed', () => {
    const draft: AccommodationDraft = {
      ...toDraft(testRoom()),
      amenities: [{ key: 'n1', labelFr: ' Lit ', labelEn: ' Bed ', icon: 'star' }],
    };
    expect(amenitiesRequest(draft)).toEqual([{ labelFr: 'Lit', labelEn: 'Bed', icon: 'star' }]);
  });

  describe('photo steps', () => {
    const room = testRoom();
    const saved = toDraft(room);

    it('sends nothing when nothing changed', () => {
      expect(photoSteps(room, saved)).toEqual([]);
    });

    it('removes first, then updates, then sends the new order', () => {
      const [cover, second, third] = saved.photos as [PhotoDraft, PhotoDraft, PhotoDraft];
      const draft = { ...saved, photos: [{ ...third, altFr: ' Salle de bain ' }, second] };
      expect(cover.id).toBe(10);
      expect(photoSteps(room, draft)).toEqual([
        { kind: 'remove', photoId: 10 },
        { kind: 'update', photoId: 12, request: { altFr: 'Salle de bain', isCover: true } },
        { kind: 'order', ids: [12, 11] },
      ]);
    });

    it('marks the first photo as cover when the API had none marked', () => {
      const unmarked = testRoom({ photos: [testPhoto(10), testPhoto(11)] });
      const draft = toDraft(unmarked);
      expect(photoSteps(unmarked, draft)).toEqual([]);
      const swapped = { ...draft, photos: [...draft.photos].reverse() };
      expect(photoSteps(unmarked, swapped)).toEqual([
        { kind: 'update', photoId: 11, request: { isCover: true } },
        { kind: 'order', ids: [11, 10] },
      ]);
    });

    it('clears an emptied alternative text', () => {
      const described = testRoom({ photos: [testPhoto(10, { isCover: true, altEn: 'Bed' })] });
      const draft = toDraft(described);
      const emptied = { ...draft, photos: draft.photos.map((photo) => ({ ...photo, altEn: ' ' })) };
      expect(photoSteps(described, emptied)).toEqual([
        { kind: 'update', photoId: 10, request: { altEn: null } },
      ]);
    });
  });

  it('keeps the typed values of the refused parts only', () => {
    const before = toDraft(testRoom());
    const typed = withPricing(withContent(before, { introFr: 'Nouveau' }), { stock: '1' });
    const after = toDraft(
      testRoom({ introFr: 'Nouveau', photos: [testPhoto(10, { isCover: true })] }),
    );
    const rebased = rebaseDraft(after, typed, new Set(['pricing', 'photos']));
    expect(rebased.content.introFr).toBe('Nouveau');
    expect(rebased.pricing.stock).toBe('1');
    // Les photos que l'API n'a plus quittent le brouillon.
    expect(rebased.photos.map((photo) => photo.id)).toEqual([10]);
  });
});
