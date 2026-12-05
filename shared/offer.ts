// Libellés de prix et messages WhatsApp préremplis, partagés par les cartes de
// prestations, le formulaire, le récapitulatif et le message envoyé au studio,
// pour garantir des montants identiques partout.
import { formatDateFull, formatDuration, formatPrice, formatTime } from './time';
import type { Service } from './types';

export const QUOTE_LABEL = 'Sur devis';
export const ON_REQUEST_LABEL = 'Prix sur demande';

/** Montant estimé, ou « Sur devis » si le tarif n'est pas connu. */
export function totalLabel(total: number | null, currency: string, locale?: string): string {
  return total === null ? QUOTE_LABEL : formatPrice(total, currency, locale);
}

/** Lignes de tarif d'une prestation pour les cartes. */
export function serviceRates(s: Service, currency: string, locale?: string) {
  const money = (n: number) => formatPrice(n, currency, locale);
  if (s.pricing_type === 'quote') return { main: ON_REQUEST_LABEL, unit: null, details: [] as string[] };
  if (s.pricing_type === 'fixed') return { main: money(s.price), unit: 'le forfait', details: [] as string[] };
  const details: string[] = [];
  if (s.tier_price != null && s.tier_min_duration != null) {
    details.push(`${money(s.tier_price)} / h dès ${formatDuration(s.tier_min_duration)}, sur toute la session`);
  }
  if (s.engineer_mode === 'optional' && s.engineer_replaces_price) {
    details.push(`Avec ingénieur du son : ${money(s.engineer_hourly_price)} / h, location comprise`);
  } else if (s.engineer_mode === 'optional' && s.engineer_hourly_price > 0) {
    details.push(`Ingénieur du son en option : + ${money(s.engineer_hourly_price)} / h`);
  } else if (s.engineer_mode === 'included') {
    details.push('Ingénieur du son inclus');
  }
  return { main: money(s.price), unit: 'l’heure', details };
}

export interface RequestSummary {
  studioName: string;
  serviceName: string;
  reference?: string | null;
  startAt?: string | null;
  endAt?: string | null;
  durationMinutes?: number | null;
  withEngineer?: boolean | null;
  engineerOffered?: boolean;
  total: number | null;
  currency: string;
  customerName?: string | null;
  timezone: string;
  locale?: string;
}

/** Message WhatsApp prérempli récapitulant une demande de réservation. */
export function bookingRequestMessage(r: RequestSummary): string {
  const lines = [
    `Bonjour ${r.studioName}, je vous envoie une demande de réservation (à confirmer par le studio) :`,
    '',
    `• Prestation : ${r.serviceName}`,
  ];
  if (r.startAt) lines.push(`• Date : ${formatDateFull(r.startAt, r.timezone, r.locale)}`);
  if (r.startAt && r.endAt) lines.push(`• Heure : ${formatTime(r.startAt, r.timezone)} – ${formatTime(r.endAt, r.timezone)}`);
  if (r.durationMinutes) lines.push(`• Durée : ${formatDuration(r.durationMinutes)}`);
  if (r.engineerOffered) lines.push(`• Ingénieur du son : ${r.withEngineer ? 'oui' : 'non'}`);
  lines.push(
    r.total === null
      ? `• Tarif : ${QUOTE_LABEL.toLowerCase()}`
      : `• Total estimé : ${formatPrice(r.total, r.currency, r.locale)} (règlement au studio)`,
  );
  if (r.customerName) lines.push(`• Nom : ${r.customerName}`);
  if (r.reference) lines.push(`• Référence : ${r.reference}`);
  lines.push('', 'Merci de me confirmer la disponibilité.');
  return lines.join('\n');
}

/** Message WhatsApp prérempli pour une demande de devis ou une prise de contact. */
export function contactRequestMessage(studioName: string, serviceName: string, kind: 'quote' | 'contact'): string {
  return kind === 'quote'
    ? `Bonjour ${studioName}, je souhaite recevoir un devis pour la prestation « ${serviceName} ». Voici mon projet : `
    : `Bonjour ${studioName}, je vous contacte au sujet de « ${serviceName} ». Voici mon projet : `;
}
