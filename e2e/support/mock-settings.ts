/**
 * Paramètres simulés pour les captures, le balayage des largeurs et les mesures de fluidité :
 * lecture et modification, avec les règles de l'API (variables, règle WhatsApp, e-mail en
 * minuscules). Coordonnées inventées ; la lettre reprend la forme de celle du seed.
 *
 * S'ajoute à mockApi() : les autres adresses restent traitées par lui.
 */
import { Page } from '@playwright/test';
import { API_PATTERN, MockUser, json } from './mock-api';

/** Personne qui gère les paramètres (settings.manage seulement). */
export const SETTINGS_MANAGER: MockUser & { id: number } = {
  id: 10,
  firstName: 'Fatou',
  lastName: 'Sarr',
  email: 'fatou.sarr@example.com',
  permissions: ['settings.manage'],
};

const VARIABLES = [
  ...[
    'firstName',
    'lastName',
    'reference',
    'accommodation',
    'checkIn',
    'checkOut',
    'nights',
    'rooms',
    'adults',
    'children',
    'amount',
    'checkInTime',
    'checkOutTime',
    'phone',
    'whatsapp',
  ].map((name) => ({ name, inSubject: true })),
  { name: 'summary', inSubject: false },
];

export interface MockSettings {
  name: string;
  address: string;
  phone: string;
  whatsapp: string | null;
  email: string;
  checkInTime: string;
  checkOutTime: string;
  confirmationSubjectFr: string;
  confirmationSubjectEn: string;
  confirmationLetterFr: string;
  confirmationLetterEn: string;
}

export function demoSettings(): MockSettings {
  return {
    name: 'Hôtel de démonstration',
    address: '1, avenue de l’Exemple, Plateau, Dakar',
    phone: '+221 30 000 00 00',
    whatsapp: '+221 70 000 00 00',
    email: 'reception@example.com',
    checkInTime: '15:00',
    checkOutTime: '12:00',
    confirmationSubjectFr: 'Votre séjour au Rysara Hôtel est confirmé',
    confirmationSubjectEn: 'Your stay at the Rysara Hotel is confirmed',
    confirmationLetterFr: [
      'Bonjour {firstName},',
      '',
      "Nous vous remercions sincèrement d'avoir choisi notre établissement et sommes heureux de vous confirmer la bonne réception de votre réservation.",
      '',
      '{summary}',
      '',
      'Toute notre équipe se réjouit de vous accueillir prochainement. Arrivée à partir de {checkInTime}, départ avant {checkOutTime}.',
      '',
      'Bien cordialement,',
      'La réception',
    ].join('\n'),
    confirmationLetterEn: [
      'Dear {firstName},',
      '',
      'Thank you very much for choosing our hotel. We are pleased to confirm that we have received your booking.',
      '',
      '{summary}',
      '',
      'Check-in from {checkInTime}, check-out before {checkOutTime}.',
      '',
      'Kind regards,',
      'The front desk',
    ].join('\n'),
  };
}

/** Textes très longs et sans espace (balayage des largeurs). */
export function longSettings(): MockSettings {
  return {
    ...demoSettings(),
    name: 'Hôtel-de-démonstration-au-nom-très-long-sans-aucun-espace-pour-le-balayage',
    address:
      'Immeuble-sans-espace-numéro-1, avenue de l’Exemple prolongée jusqu’au bout de la presqu’île, Plateau, Dakar',
    email: 'reception.service-des-reservations.equipe-de-nuit@tres-long-sous-domaine.example.com',
    confirmationSubjectFr: `Votre séjour {reference} au ${'Rysara-Hôtel-'.repeat(8)} est confirmé`,
    confirmationLetterFr: `${demoSettings().confirmationLetterFr}\n${'mot-sans-espace-'.repeat(20)}`,
  };
}

function error(code: string, status: number, fields?: Record<string, string>) {
  return { statusCode: status, code, message: code, ...(fields ? { errors: fields } : {}) };
}

const VARIABLE = /\{([^{}]*)\}/g;
const TEMPLATES = [
  'confirmationSubjectFr',
  'confirmationSubjectEn',
  'confirmationLetterFr',
  'confirmationLetterEn',
] as const;

function templateError(text: string, subject: boolean): string | null {
  const names = [...text.matchAll(VARIABLE)].map((match) => match[1]);
  if (names.some((name) => !VARIABLES.some((variable) => variable.name === name))) {
    return 'UNKNOWN_VARIABLE';
  }
  if (/[{}]/.test(text.replace(VARIABLE, ''))) {
    return 'UNMATCHED_BRACE';
  }
  if (subject && names.includes('summary')) {
    return 'NOT_APPLICABLE';
  }
  return null;
}

/** Simule `/admin/settings` et `/settings` sur `state` (modifié en place, comme l'API). */
export async function mockSettings(
  page: Page,
  state: MockSettings = demoSettings(),
): Promise<void> {
  let updatedAt = '2026-01-05T10:00:00.000Z';
  const admin = () => ({ ...state, updatedAt, variables: VARIABLES });
  await page.route(API_PATTERN, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace(/^.*\/api/, '');
    const method = request.method();
    if (method === 'GET' && path === '/settings') {
      const { name, address, phone, whatsapp, email, checkInTime, checkOutTime } = state;
      return json(route, 200, { name, address, phone, whatsapp, email, checkInTime, checkOutTime });
    }
    if (path !== '/admin/settings') {
      return route.fallback();
    }
    if (method === 'GET') {
      return json(route, 200, admin());
    }
    if (method !== 'PATCH') {
      return route.fallback();
    }
    const body = request.postDataJSON() as Partial<MockSettings>;
    const errors: Record<string, string> = {};
    for (const field of TEMPLATES) {
      const text = body[field];
      if (text !== undefined) {
        const problem = templateError(text, field.startsWith('confirmationSubject'));
        if (problem) {
          errors[field] = problem;
        }
      }
    }
    const merged = { ...state, ...body };
    if (merged.whatsapp === null || merged.whatsapp === '') {
      let used = false;
      for (const field of TEMPLATES) {
        if (merged[field].includes('{whatsapp}')) {
          used = true;
          if (body[field] !== undefined) {
            errors[field] ??= 'WHATSAPP_MISSING';
          }
        }
      }
      if (used && body.whatsapp !== undefined) {
        errors['whatsapp'] = 'USED_IN_LETTER';
      }
    }
    if (Object.keys(errors).length) {
      return json(route, 400, error('VALIDATION_FAILED', 400, errors));
    }
    Object.assign(state, body, body.email ? { email: body.email.toLowerCase() } : {});
    updatedAt = new Date().toISOString();
    return json(route, 200, admin());
  });
}
