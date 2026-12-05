import type { Slot } from '@shared/types';

export interface Draft {
  serviceId: string | null;
  duration: number;
  withEngineer: boolean;
  optionIds: string[];
  date: string | null;
  slot: Slot | null;
  name: string;
  phoneCode: string;
  phoneNumber: string;
  email: string;
  artist: string;
  participants: number;
  project: string;
  terms: boolean;
  consent: boolean;
  website: string; // champ piège anti-robots (invisible)
}

export type FieldErrors = Partial<Record<keyof Draft | 'phone', string>>;

export const COUNTRY_CODES: { code: string; label: string }[] = [
  { code: '+33', label: 'France' },
  { code: '+32', label: 'Belgique' },
  { code: '+41', label: 'Suisse' },
  { code: '+352', label: 'Luxembourg' },
  { code: '+377', label: 'Monaco' },
  { code: '+262', label: 'La Réunion / Mayotte' },
  { code: '+590', label: 'Guadeloupe' },
  { code: '+596', label: 'Martinique' },
  { code: '+594', label: 'Guyane' },
  { code: '+1', label: 'Canada / États-Unis' },
  { code: '+44', label: 'Royaume-Uni' },
  { code: '+49', label: 'Allemagne' },
  { code: '+34', label: 'Espagne' },
  { code: '+39', label: 'Italie' },
  { code: '+351', label: 'Portugal' },
  { code: '+31', label: 'Pays-Bas' },
  { code: '+212', label: 'Maroc' },
  { code: '+213', label: 'Algérie' },
  { code: '+216', label: 'Tunisie' },
  { code: '+221', label: 'Sénégal' },
  { code: '+225', label: "Côte d'Ivoire" },
  { code: '+237', label: 'Cameroun' },
  { code: '+243', label: 'RD Congo' },
];

/** Numéro saisi → E.164. Supprime le 0 national initial (06… → +336…). */
export function toE164(code: string, number: string): string {
  const digits = number.replace(/\D/g, '');
  if (number.trim().startsWith('+')) return `+${digits}`;
  return `${code}${digits.replace(/^0+/, '')}`;
}
