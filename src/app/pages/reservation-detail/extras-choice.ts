import { extraPriceLabel } from '../../core/reservations/reservation-labels';
import {
  BillingMode,
  ExtraChoice,
  ExtraLine,
  PublicExtra,
} from '../../core/reservations/reservations.model';

/** Jours d'un service facturé par jour : 1 à 366 (limite de l'API). */
export const MAX_EXTRA_DAYS = 366;

/** Un service proposé dans la fenêtre « Services » : coché ou non, avec ses jours. */
export interface ExtraOption {
  readonly code: string;
  readonly name: string;
  readonly price: string;
  readonly billing: BillingMode;
  /** Service retiré du site : gardé tant qu'il n'est pas décoché. */
  readonly offline: boolean;
}

/** État de la fenêtre : codes cochés et jours tapés (services à la journée). */
export interface ExtrasDraft {
  readonly selected: ReadonlySet<string>;
  readonly days: Readonly<Record<string, string>>;
}

/**
 * Services proposés : ceux en ligne (liste publique, dans son ordre), puis ceux de la réservation
 * qui ne sont plus en ligne (leur prix reste celui figé sur la réservation).
 */
export function extraOptions(
  online: readonly PublicExtra[],
  lines: readonly ExtraLine[],
): ExtraOption[] {
  const options: ExtraOption[] = online.map((extra) => ({
    code: extra.code,
    name: extra.name.fr,
    price: extraPriceLabel(extra.onRequest ? null : extra.price, extra.billing),
    billing: extra.billing,
    offline: false,
  }));
  const known = new Set(options.map(({ code }) => code));
  for (const line of lines) {
    if (line.code && !known.has(line.code)) {
      known.add(line.code);
      options.push({
        code: line.code,
        name: line.nameFr,
        price: extraPriceLabel(line.unitPrice, line.billing),
        billing: line.billing,
        offline: true,
      });
    }
  }
  return options;
}

/** Une ligne sans code (service supprimé) ne peut pas être renvoyée : la fenêtre ne s'ouvre pas. */
export function hasUneditableLine(lines: readonly ExtraLine[]): boolean {
  return lines.some((line) => !line.code);
}

export function draftOf(lines: readonly ExtraLine[]): ExtrasDraft {
  const days: Record<string, string> = {};
  for (const line of lines) {
    if (line.billing === 'PER_DAY' && line.quantity !== null) {
      days[line.code] = String(line.quantity);
    }
  }
  return { selected: new Set(lines.map(({ code }) => code)), days };
}

/** Jours d'un service à la journée : vide = inconnus (sans montant) ; sinon 1 à 366. */
export function parseDays(text: string): number | null | 'invalid' {
  const value = text.trim();
  if (!value) {
    return null;
  }
  if (!/^\d{1,3}$/.test(value)) {
    return 'invalid';
  }
  const days = Number(value);
  return days >= 1 && days <= MAX_EXTRA_DAYS ? days : 'invalid';
}

/** Corps de PUT …/extras (liste complète), ou le premier code aux jours incorrects. */
export function extrasRequest(
  options: readonly ExtraOption[],
  draft: ExtrasDraft,
): { extras: ExtraChoice[] } | { invalidDays: string } {
  const extras: ExtraChoice[] = [];
  for (const option of options) {
    if (!draft.selected.has(option.code)) {
      continue;
    }
    if (option.billing !== 'PER_DAY') {
      extras.push({ code: option.code });
      continue;
    }
    const days = parseDays(draft.days[option.code] ?? '');
    if (days === 'invalid') {
      return { invalidDays: option.code };
    }
    extras.push({ code: option.code, days });
  }
  return { extras };
}

/** Même liste que la réservation (rien à envoyer) ? */
export function sameExtras(lines: readonly ExtraLine[], extras: readonly ExtraChoice[]): boolean {
  if (lines.length !== extras.length) {
    return false;
  }
  return extras.every((choice) => {
    const line = lines.find(({ code }) => code === choice.code);
    return (
      line !== undefined &&
      (line.billing !== 'PER_DAY' || (line.quantity ?? null) === (choice.days ?? null))
    );
  });
}

/**
 * Service coché ou décoché. Un service à la journée coché sans jours est prérempli avec le nombre
 * de nuits du séjour (au moins 1) ; on peut le changer, ou le vider (« inconnu »).
 */
export function toggleInDraft(
  draft: ExtrasDraft,
  option: Pick<ExtraOption, 'code' | 'billing'>,
  checked: boolean,
  nights: number,
): ExtrasDraft {
  const selected = new Set(draft.selected);
  let days = draft.days;
  if (checked) {
    selected.add(option.code);
    if (option.billing === 'PER_DAY' && !(days[option.code] ?? '').trim()) {
      days = { ...days, [option.code]: String(Math.min(MAX_EXTRA_DAYS, Math.max(1, nights))) };
    }
  } else {
    selected.delete(option.code);
  }
  return { selected, days };
}

/** Erreur de champ de l'API (« extras.1.days ») → code du service envoyé à cette place. */
export function extraOfField(field: string, sent: readonly ExtraChoice[]): string | null {
  const match = /^extras\.(\d+)(\.|$)/.exec(field);
  return match ? (sent[Number(match[1])]?.code ?? null) : null;
}
