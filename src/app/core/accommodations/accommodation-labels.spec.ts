import { testPhoto, testRoom, testStudio } from '../../testing/accommodations-fakes';
import {
  coverOf,
  mainPhotoView,
  moveInOrder,
  photoUrl,
  priceLabel,
  publicPageUrl,
  summaryLabel,
} from './accommodation-labels';

describe('accommodation labels', () => {
  it('summarises a room and a studio like the template', () => {
    expect(summaryLabel(testRoom())).toBe('20 m² · 2 adultes, 1 enfant · 4 chambres');
    expect(summaryLabel(testRoom({ maxAdults: 1, maxChildren: 0, stock: 1 }))).toBe(
      '20 m² · 1 adulte · 1 chambre',
    );
    expect(summaryLabel(testStudio())).toBe('58 m² · 2 chambres');
  });

  it('shows the « from » price given by the API, or nothing', () => {
    expect(priceLabel(testRoom())).toBe('dès 132 500 FCFA / nuit');
    expect(priceLabel(testStudio())).toBe('dès 540 000 FCFA / sem.');
    expect(priceLabel(testRoom({ nightlyRate: null }))).toBe('');
  });

  it('picks the marked cover, else the first photo', () => {
    expect(coverOf([testPhoto(1), testPhoto(2, { isCover: true })])?.id).toBe(2);
    expect(coverOf([testPhoto(1), testPhoto(2)])?.id).toBe(1);
    expect(coverOf([])).toBeNull();
  });

  it('builds the public addresses from the site address', () => {
    expect(photoUrl('https://www.example.com', '/assets/a.webp')).toBe(
      'https://www.example.com/assets/a.webp',
    );
    expect(publicPageUrl('https://www.example.com', 'chambre-jardin')).toBe(
      'https://www.example.com/accommodation/chambre-jardin',
    );
  });

  it('moves one item, and keeps the order outside the limits', () => {
    expect(moveInOrder([1, 2, 3], 2, -1)).toEqual([1, 3, 2]);
    expect(moveInOrder([1, 2, 3], 2, -2)).toEqual([3, 1, 2]);
    expect(moveInOrder([1, 2, 3], 0, -1)).toEqual([1, 2, 3]);
    expect(moveInOrder([1, 2, 3], 2, 1)).toEqual([1, 2, 3]);
  });

  it('builds the main photo of a reservation like the accommodations pages', () => {
    const site = 'https://www.example.com';
    expect(mainPhotoView(site, null, 'Studio')).toBeNull();
    expect(
      mainPhotoView(site, { path: '/assets/rooms/a.webp', altFr: 'Lit double' }, 'Studio'),
    ).toEqual({ src: 'https://www.example.com/assets/rooms/a.webp', alt: 'Lit double' });
    expect(mainPhotoView(site, { path: '/assets/rooms/a.webp', altFr: '  ' }, 'Studio')?.alt).toBe(
      'Studio, photo principale',
    );
    expect(mainPhotoView(site, { path: '/assets/rooms/a.webp', altFr: null }, 'Studio')?.alt).toBe(
      'Studio, photo principale',
    );
  });
});
