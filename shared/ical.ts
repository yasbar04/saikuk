// Génération d'un calendrier iCalendar (RFC 5545) pour l'export des réservations.
// Heures en UTC (suffixe Z) : aucune définition de fuseau nécessaire, chaque
// application d'agenda les affiche dans le fuseau de l'utilisateur.
import { STATUS_LABELS } from './status';
import { formatDuration, formatPrice } from './time';
import type { AdminBooking, BlockedSlot } from './types';

export interface ICalOptions {
  calendarName: string;
  timezone: string;
  adminUrl?: string;
  locale?: string;
  /** Domaine utilisé dans les identifiants uniques (UID). */
  uidDomain?: string;
}

/** Échappement des valeurs texte (RFC 5545 §3.3.11). */
export function escapeText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Repli des lignes à 75 octets UTF-8 (RFC 5545 §3.1), sans couper un caractère. */
export function foldLine(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let current = '';
  let size = 0;
  const limit = () => (parts.length === 0 ? 75 : 74); // la ligne de continuation commence par un espace
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (size + bytes > limit()) {
      parts.push(current);
      current = '';
      size = 0;
    }
    current += char;
    size += bytes;
  }
  parts.push(current);
  return parts.join('\r\n ');
}

/** 2026-12-15T13:00:00.000Z → 20261215T130000Z */
export function icalDate(iso: string): string {
  return new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

const STATUS: Partial<Record<AdminBooking['status'], string>> = {
  pending: 'TENTATIVE',
  confirmed: 'CONFIRMED',
  completed: 'CONFIRMED',
};

/** Réservations exportées : en attente, confirmées, terminées. */
export const EXPORTED_STATUSES: AdminBooking['status'][] = ['pending', 'confirmed', 'completed'];

export function buildICalendar(bookings: AdminBooking[], blocked: BlockedSlot[], opts: ICalOptions, now = new Date()): string {
  const domain = opts.uidDomain ?? 'studio.local';
  const stamp = icalDate(now.toISOString());
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:-//${escapeText(opts.calendarName)}//Reservations//FR`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(opts.calendarName)}`,
    `X-WR-TIMEZONE:${opts.timezone}`,
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
  ];

  for (const b of bookings) {
    const status = STATUS[b.status];
    if (!status) continue;
    const label = b.status === 'pending' ? `[${STATUS_LABELS.pending}] ` : '';
    const who = b.artist_name ? `${b.customer_name} (${b.artist_name})` : b.customer_name;
    const details = [
      `Référence : ${b.reference}`,
      `Statut : ${STATUS_LABELS[b.status]}`,
      `Client : ${who}`,
      b.phone ? `Téléphone : ${b.phone}` : null,
      b.email ? `E-mail : ${b.email}` : null,
      `Durée : ${formatDuration(b.duration_minutes)}`,
      `Participants : ${b.participants}`,
      `Ingénieur du son : ${b.with_engineer ? 'oui' : 'non'}`,
      `Montant : ${b.quote_required ? 'sur devis' : formatPrice(b.total_price, b.currency, opts.locale)}`,
      b.project_description ? `Projet : ${b.project_description}` : null,
      b.admin_notes ? `Note interne : ${b.admin_notes}` : null,
      opts.adminUrl ? `Gérer : ${opts.adminUrl}?booking=${b.id}` : null,
    ].filter(Boolean) as string[];

    lines.push(
      'BEGIN:VEVENT',
      `UID:${b.id}@${domain}`,
      `DTSTAMP:${stamp}`,
      `LAST-MODIFIED:${icalDate(b.updated_at)}`,
      `CREATED:${icalDate(b.created_at)}`,
      `DTSTART:${icalDate(b.start_at)}`,
      `DTEND:${icalDate(b.end_at)}`,
      `SUMMARY:${escapeText(`${label}${b.service_name} : ${who}`)}`,
      `DESCRIPTION:${escapeText(details.join('\n'))}`,
      `STATUS:${status}`,
      'TRANSP:OPAQUE',
      ...(opts.adminUrl ? [`URL:${opts.adminUrl}?booking=${b.id}`] : []),
      'END:VEVENT',
    );
  }

  for (const s of blocked) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:blocked-${s.id}@${domain}`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${icalDate(s.start_at)}`,
      `DTEND:${icalDate(s.end_at)}`,
      `SUMMARY:${escapeText(`Bloqué${s.reason ? ` : ${s.reason}` : ''}`)}`,
      'STATUS:CONFIRMED',
      'TRANSP:OPAQUE',
      'END:VEVENT',
    );
  }

  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}
