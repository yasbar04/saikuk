// Export iCalendar des réservations (téléchargement admin + abonnement par lien secret).
import { buildICalendar, EXPORTED_STATUSES } from '../../shared/ical';
import { addDays, todayInTz, zonedToUtc } from '../../shared/time';
import type { Env } from '../env';
import { type Db, iso } from '../lib/db';
import { safeEqual } from '../lib/http';
import { loadSettings, mapBooking } from './site';

const FEED_KEY = 'calendar_feed';

export async function buildExport(db: Db, env: Env, origin: string, range?: { from?: string; to?: string }): Promise<string> {
  const settings = await loadSettings(db);
  const tz = settings.timezone ?? 'Europe/Paris';
  const today = todayInTz(tz);
  const from = range?.from ?? addDays(today, -90);
  const to = range?.to ?? addDays(today, 365);
  const start = zonedToUtc(from, '00:00', tz);
  const end = zonedToUtc(addDays(to, 1), '00:00', tz);

  const [bookings, blocked] = await Promise.all([
    db.query(
      `select * from public.bookings
        where start_at < $2 and end_at > $1
          and status = any (select jsonb_array_elements_text($3::text::jsonb)::public.booking_status)
          and not (status = 'pending' and expires_at is not null and expires_at <= now())
        order by start_at`,
      [start, end, JSON.stringify(EXPORTED_STATUSES)],
    ),
    db.query('select * from public.blocked_slots where start_at < $2 and end_at > $1 order by start_at', [start, end]),
  ]);

  const base = (env.PUBLIC_SITE_URL || origin).replace(/\/$/, '');
  return buildICalendar(
    bookings.map(mapBooking),
    blocked.map((b) => ({ id: String(b.id), start_at: iso(b.start_at), end_at: iso(b.end_at), reason: (b.reason as string) ?? null, all_day: Boolean(b.all_day) })),
    {
      calendarName: `${settings.studio?.name ?? 'Studio'} — Réservations`,
      timezone: tz,
      adminUrl: `${base}/admin`,
      locale: settings.locale,
      uidDomain: new URL(base).hostname,
    },
  );
}

export function icsResponse(body: string, filename?: string): Response {
  const headers = new Headers({
    'content-type': 'text/calendar; charset=utf-8',
    'cache-control': 'private, no-store',
    'x-robots-tag': 'noindex',
  });
  if (filename) headers.set('content-disposition', `attachment; filename="${filename}"`);
  return new Response(body, { headers });
}

// -----------------------------------------------------------------------------
// Jeton d'abonnement (paramètre privé, jamais lisible avec la clé publique)
// -----------------------------------------------------------------------------
export async function getFeedToken(db: Db): Promise<string | null> {
  const rows = await db.query<{ token: string | null }>(`select value ->> 'token' as token from public.site_settings where key = $1`, [FEED_KEY]);
  return rows[0]?.token ?? null;
}

export async function setFeedToken(db: Db, token: string | null): Promise<void> {
  await db.query(
    `insert into public.site_settings (key, value, is_public) values ($1, $2::text::jsonb, false)
     on conflict (key) do update set value = excluded.value, is_public = false`,
    [FEED_KEY, JSON.stringify({ token })],
  );
}

export function newFeedToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function isValidFeedToken(db: Db, candidate: string): Promise<boolean> {
  const token = await getFeedToken(db);
  return Boolean(token && candidate.length === token.length && safeEqual(candidate, token));
}

export function feedUrl(env: Env, origin: string, token: string): string {
  return `${(env.PUBLIC_SITE_URL || origin).replace(/\/$/, '')}/api/calendar/${token}.ics`;
}
