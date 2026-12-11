import { ExtrasApi } from '../core/extras/extras-api';
import { AdminExtra } from '../core/extras/extras.model';

/** Service de test : transfert au forfait, en ligne (même forme que `GET /admin/extras`). */
export function testTransfer(overrides: Partial<AdminExtra> = {}): AdminExtra {
  return {
    id: 1,
    code: 'transfert-aeroport',
    displayOrder: 1,
    isPublished: true,
    nameFr: 'Transfert aéroport',
    nameEn: 'Airport transfer',
    descriptionFr: 'Aller simple, par chambre',
    descriptionEn: 'One way, per room',
    price: 35000,
    billing: 'FLAT',
    onRequest: false,
    createdAt: '2026-01-05T10:00:00.000Z',
    updatedAt: '2026-01-05T10:00:00.000Z',
    ...overrides,
  };
}

/** Service de test au nom long, facturé par jour, masqué. */
export function testDriver(overrides: Partial<AdminExtra> = {}): AdminExtra {
  return {
    id: 2,
    code: 'voiture-avec-chauffeur',
    displayOrder: 2,
    isPublished: false,
    nameFr: 'Voiture avec chauffeur',
    nameEn: 'Car with driver',
    descriptionFr: 'Selon les jours utilisés',
    descriptionEn: 'Depending on the days used',
    price: 25000,
    billing: 'PER_DAY',
    onRequest: false,
    createdAt: '2026-01-05T10:00:00.000Z',
    updatedAt: '2026-01-05T10:00:00.000Z',
    ...overrides,
  };
}

/** Service de test « sur demande », en ligne. */
export function testSpa(overrides: Partial<AdminExtra> = {}): AdminExtra {
  return {
    id: 3,
    code: 'massage',
    displayOrder: 3,
    isPublished: true,
    nameFr: 'Massage en chambre',
    nameEn: 'In-room massage',
    descriptionFr: 'Confirmé par l’hôtel',
    descriptionEn: 'Confirmed by the hotel',
    price: null,
    billing: 'FLAT',
    onRequest: true,
    createdAt: '2026-01-05T10:00:00.000Z',
    updatedAt: '2026-01-05T10:00:00.000Z',
    ...overrides,
  };
}

/** Fausse API des services : chaque méthode est un vi.fn() à régler dans le test. */
export function fakeExtrasApi() {
  return {
    list: vi.fn<ExtrasApi['list']>(() =>
      Promise.resolve([testTransfer(), testDriver(), testSpa()]),
    ),
    create: vi.fn<ExtrasApi['create']>(),
    update: vi.fn<ExtrasApi['update']>(),
    setVisibility: vi.fn<ExtrasApi['setVisibility']>(),
    reorder: vi.fn<ExtrasApi['reorder']>(),
    remove: vi.fn<ExtrasApi['remove']>(),
  };
}
