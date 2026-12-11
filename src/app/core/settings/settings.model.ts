/**
 * Paramètres de l'hôtel vus par le back-office (`GET /admin/settings`, rysara-api
 * src/settings/settings-views.ts) : une seule ligne, modifiée champ par champ.
 */
export interface AdminSettings {
  readonly name: string;
  readonly address: string;
  readonly phone: string;
  /** null : pas de WhatsApp. */
  readonly whatsapp: string | null;
  /** E-mail de l'hôtel : notifications « Nouvelle demande » et « Nouveau message », Reply-To. */
  readonly email: string;
  /** HH:MM */
  readonly checkInTime: string;
  /** HH:MM */
  readonly checkOutTime: string;
  readonly confirmationSubjectFr: string;
  readonly confirmationSubjectEn: string;
  readonly confirmationLetterFr: string;
  readonly confirmationLetterEn: string;
  readonly updatedAt: string;
  /** Variables des objets et des lettres ; `inSubject` : permise dans l'objet. */
  readonly variables: readonly LetterVariable[];
}

export interface LetterVariable {
  readonly name: string;
  readonly inSubject: boolean;
}

/** Champs modifiables ; absent = inchangé, whatsapp null = pas de WhatsApp. */
export type UpdateSettingsRequest = Partial<
  Omit<AdminSettings, 'updatedAt' | 'variables' | 'whatsapp'> & { whatsapp: string | null }
>;
