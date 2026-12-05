// Routes publiques : contenu du site, disponibilités, création de réservation.
import {
  availabilityMonthQuerySchema,
  availabilityQuerySchema,
  bookingRequestSchema,
} from '../../shared/schemas';
import type { BookingCreated, DayAvailability, Slot } from '../../shared/types';
import type { Ctx } from '../lib/context';
import { iso, num } from '../lib/db';
import { HttpError, clientIp, json, parse, readJson } from '../lib/http';
import { rateLimit } from '../middleware/security';
import { createBooking } from '../services/bookings';
import { dispatchNotifications } from '../services/notifications';
import { getSiteDataCached, loadServices } from '../services/site';
import { verifyTurnstile } from '../services/turnstile';
import { buildExport, icsResponse, isValidFeedToken } from '../services/calendar-export';

export async function getSite(ctx: Ctx): Promise<Response> {
  const data = await getSiteDataCached(ctx.db);
  return json(data, { headers: { 'cache-control': 'public, max-age=30' } });
}

export async function getServices(ctx: Ctx): Promise<Response> {
  return json(await loadServices(ctx.db), { headers: { 'cache-control': 'public, max-age=30' } });
}

async function assertServiceDuration(ctx: Ctx, serviceId: string, duration: number) {
  const rows = await ctx.db.query(
    "select min_duration, max_duration from public.services where id = $1 and is_active and booking_mode = 'slot'",
    [serviceId],
  );
  if (!rows[0]) throw new HttpError(404, 'service_unavailable');
  if (duration < num(rows[0].min_duration) || duration > num(rows[0].max_duration)) {
    throw new HttpError(400, 'invalid_duration');
  }
}

/** GET /api/availability?service_id&date=YYYY-MM-DD&duration=120 → créneaux libres. */
export async function getAvailability(ctx: Ctx): Promise<Response> {
  await rateLimit(ctx, 'API_LIMITER');
  const q = parse(availabilityQuerySchema, Object.fromEntries(ctx.url.searchParams));
  await assertServiceDuration(ctx, q.service_id, q.duration);
  const rows = await ctx.db.query('select slot_start, slot_end from studio_private.available_slots($1::date, $2::integer)', [
    q.date,
    q.duration,
  ]);
  const slots: Slot[] = rows.map((r) => ({ start: iso(r.slot_start), end: iso(r.slot_end) }));
  return json({ date: q.date, duration: q.duration, slots });
}

/** GET /api/availability/days?service_id&from&to&duration → nombre de créneaux libres par jour. */
export async function getAvailabilityDays(ctx: Ctx): Promise<Response> {
  await rateLimit(ctx, 'API_LIMITER');
  const q = parse(availabilityMonthQuerySchema, Object.fromEntries(ctx.url.searchParams));
  await assertServiceDuration(ctx, q.service_id, q.duration);
  const rows = await ctx.db.query(
    'select day::text as day, slots from studio_private.availability_summary($1::date, $2::date, $3::integer)',
    [q.from, q.to, q.duration],
  );
  const days: DayAvailability[] = rows.map((r) => ({ date: String(r.day).slice(0, 10), slots: num(r.slots) }));
  return json({ days });
}

/** POST /api/bookings — création d'une demande de réservation. */
export async function postBooking(ctx: Ctx): Promise<Response> {
  await rateLimit(ctx, 'BOOKING_LIMITER');
  const input = parse(bookingRequestSchema, await readJson(ctx.request));
  await verifyTurnstile(ctx.env, input.turnstile_token, clientIp(ctx.request));

  const booking = await createBooking(
    ctx.db,
    {
      service_id: input.service_id,
      start_at: input.start_at,
      duration_minutes: input.duration_minutes,
      with_engineer: input.with_engineer,
      option_ids: input.option_ids,
      customer_name: input.customer_name,
      artist_name: input.artist_name,
      phone: input.phone,
      email: input.email,
      participants: input.participants,
      project_description: input.project_description,
      whatsapp_consent: input.whatsapp_consent,
    },
    'website',
  );

  // Notification au propriétaire après validation de la transaction.
  // Si l'envoi échoue, la tâche planifiée réessaiera : la réservation reste enregistrée.
  ctx.waitUntil(
    dispatchNotifications(ctx.db, ctx.env, { bookingId: booking.id, origin: ctx.url.origin }).catch((e) =>
      console.error('[notifications] envoi différé en échec', e),
    ),
  );

  const body: BookingCreated = {
    reference: booking.reference,
    status: booking.status,
    start_at: booking.start_at,
    end_at: booking.end_at,
    total_price: booking.quote_required ? null : booking.total_price,
    currency: booking.currency,
  };
  return json(body, { status: 201 });
}

/** GET /api/calendar/<jeton>.ics — abonnement d'agenda (lien secret, réservé au studio). */
export async function getCalendarFeedPublic(ctx: Ctx): Promise<Response> {
  await rateLimit(ctx, 'API_LIMITER');
  const token = ctx.params.token.replace(/\.ics$/, '');
  if (!/^[0-9a-f]{64}$/.test(token) || !(await isValidFeedToken(ctx.db, token))) {
    throw new HttpError(404, 'not_found');
  }
  return icsResponse(await buildExport(ctx.db, ctx.env, ctx.url.origin));
}
