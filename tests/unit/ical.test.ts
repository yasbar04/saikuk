import { describe, expect, it } from 'vitest';
import { buildICalendar, escapeText, foldLine, icalDate } from '../../shared/ical';
import type { AdminBooking } from '../../shared/types';

const booking = (over: Partial<AdminBooking> = {}): AdminBooking => ({
  id: '6f1c2b8e-2f43-4a51-9f1a-0d5d8d6f9a11',
  reference: 'SAIKUK-000125',
  service_id: null,
  service_name: 'Enregistrement vocal',
  customer_name: 'Jean Dupont',
  artist_name: 'JD, Music',
  phone: '+33612345678',
  email: null,
  participants: 2,
  project_description: 'Single;\nversion longue',
  start_at: '2026-12-15T13:00:00.000Z',
  end_at: '2026-12-15T16:00:00.000Z',
  duration_minutes: 180,
  with_engineer: true,
  total_price: 180,
  currency: 'EUR',
  status: 'confirmed',
  source: 'website',
  customer_whatsapp_consent: false,
  expires_at: null,
  admin_notes: null,
  created_at: '2026-12-01T10:00:00.000Z',
  updated_at: '2026-12-02T10:00:00.000Z',
  ...over,
});

const opts = { calendarName: 'Saikuk — Réservations', timezone: 'Europe/Paris', adminUrl: 'https://www.saikuk.fr/admin', uidDomain: 'www.saikuk.fr' };

describe('iCalendar', () => {
  it('format des dates UTC', () => {
    expect(icalDate('2026-12-15T13:00:00.000Z')).toBe('20261215T130000Z');
  });

  it('échappe les caractères spéciaux', () => {
    expect(escapeText('a,b;c\\d\ne')).toBe('a\\,b\\;c\\\\d\\ne');
  });

  it('replie les lignes longues à 75 octets sans couper un caractère accentué', () => {
    const folded = foldLine('DESCRIPTION:' + 'é'.repeat(80));
    for (const line of folded.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(folded.split('\r\n').slice(1).every((l) => l.startsWith(' '))).toBe(true);
    expect(folded.replace(/\r\n /g, '')).toBe('DESCRIPTION:' + 'é'.repeat(80));
  });

  it('génère un calendrier valide (CRLF, événements, statuts)', () => {
    const ics = buildICalendar(
      [booking(), booking({ id: 'b2', status: 'pending', reference: 'SAIKUK-000126' }), booking({ id: 'b3', status: 'cancelled' })],
      [{ id: 'x1', start_at: '2026-12-20T09:00:00.000Z', end_at: '2026-12-20T21:00:00.000Z', reason: 'Congés', all_day: true }],
      opts,
      new Date('2026-12-05T10:00:00Z'),
    );
    expect(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics.split('\r\n').every((l) => !l.includes('\n'))).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(3); // annulée exclue + 1 blocage
    expect(ics).toContain('UID:6f1c2b8e-2f43-4a51-9f1a-0d5d8d6f9a11@www.saikuk.fr');
    expect(ics).toContain('DTSTART:20261215T130000Z');
    expect(ics).toContain('DTEND:20261215T160000Z');
    expect(ics).toContain('STATUS:CONFIRMED');
    expect(ics).toContain('STATUS:TENTATIVE');
    expect(ics).toContain('SUMMARY:[En attente] Enregistrement vocal : Jean Dupont (JD\\, Music)');
    expect(ics.replace(/\r\n /g, '')).toContain('Projet : Single\\;\\nversion longue');
    expect(ics).toContain('SUMMARY:Bloqué : Congés');
  });
});
