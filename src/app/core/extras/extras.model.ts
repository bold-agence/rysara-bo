import { BillingMode } from '../reservations/reservations.model';

export type { BillingMode };

/**
 * Service de l'hôtel vu par le back-office (`GET /admin/extras`, rysara-api
 * src/extras/extra-views.ts). Le code est généré par l'API depuis le nom français à la création
 * et ne change plus.
 */
export interface AdminExtra {
  readonly id: number;
  readonly code: string;
  readonly displayOrder: number;
  readonly isPublished: boolean;
  readonly nameFr: string;
  readonly nameEn: string;
  readonly descriptionFr: string;
  readonly descriptionEn: string;
  /** FCFA ; null pour un service sur demande. */
  readonly price: number | null;
  readonly billing: BillingMode;
  readonly onRequest: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** Création : le service arrive masqué, à la fin de la liste (défauts de l'API). */
export interface CreateExtraRequest {
  nameFr: string;
  nameEn: string;
  descriptionFr: string;
  descriptionEn: string;
  billing: BillingMode;
  onRequest: boolean;
  price: number | null;
}

/** Modification : champ absent = inchangé ; onRequest: true efface le prix. */
export type UpdateExtraRequest = Partial<CreateExtraRequest>;
