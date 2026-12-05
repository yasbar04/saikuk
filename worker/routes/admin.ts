// Routes d'administration. Toutes exigent un administrateur authentifié
// (vérifié dans worker/index.ts via requireAdmin avant d'arriver ici).
import {
  adminBookingCreateSchema,
  adminBookingPatchSchema,
  adminBookingsQuerySchema,
  blockedSlotSchema,
  contentSchemas,
  CONTENT_TABLES,
  openingHoursSchema,
  PRIVATE_SETTINGS,
  retrySchema,
  settingsSchemas,
  type ContentTable,
  type SettingsKey,
} from '../../shared/schemas';
import { computePrice } from '../../shared/pricing';
import { addDays, todayInTz, zonedToUtc } from '../../shared/time';
import type { BookingStatus } from '../../shared/types';
import type { Ctx } from '../lib/context';
import { businessErrorCode, iso, isoOrNull, num, type Row } from '../lib/db';
import { HttpError, json, parse, readJson } from '../lib/http';
import { createBooking } from '../services/bookings';
import { dispatchNotifications, retryNotification } from '../services/notifications';
import { loadOpeningHours, loadServices, loadSettings, mapBooking, mapOption, mapService, purgeSiteCache } from '../services/site';
import { uploadMedia } from '../services/storage';
import { buildExport, feedUrl, getFeedToken, icsResponse, newFeedToken, setFeedToken } from '../services/calendar-export';
import { isWhatsAppLive } from '../services/whatsapp';

const PAGE_SIZE = 25;

async function tz(ctx: Ctx): Promise<string> {
  return (await loadSettings(ctx.db)).timezone ?? 'Europe/Paris';
}

export async function getMe(ctx: Ctx): Promise<Response> {
  return json({
    email: ctx.admin?.email,
    whatsapp: { live: isWhatsAppLive(ctx.env), template: Boolean(ctx.env.WHATSAPP_BOOKING_TEMPLATE_NAME) },
    storage: Boolean(ctx.env.SUPABASE_URL && ctx.env.SUPABASE_SERVICE_ROLE_KEY),
    environment: ctx.env.ENVIRONMENT ?? 'production',
  });
}

// -----------------------------------------------------------------------------
// Tableau de bord
// -----------------------------------------------------------------------------
export async function getDashboard(ctx: Ctx): Promise<Response> {
  const zone = await tz(ctx);
  const today = todayInTz(zone);
  const dayStart = zonedToUtc(today, '00:00', zone);
  const dayEnd = zonedToUtc(addDays(today, 1), '00:00', zone);
  const weekEnd = zonedToUtc(addDays(today, 7), '00:00', zone);

  const [counts] = await ctx.db.query(
    `select
       count(*) filter (where start_at >= $1 and start_at < $2 and status in ('pending','confirmed','completed')) as today,
       count(*) filter (where start_at >= $1 and start_at < $3 and status in ('pending','confirmed','completed')) as week,
       count(*) filter (where status = 'pending' and (expires_at is null or expires_at > now())) as pending,
       count(*) filter (where status = 'confirmed' and start_at >= now()) as confirmed_upcoming,
       coalesce(sum(total_price) filter (where status = 'confirmed' and start_at >= now()), 0) as forecast
     from public.bookings`,
    [dayStart, dayEnd, weekEnd],
  );
  const upcoming = await ctx.db.query(
    `select * from public.bookings
      where start_at >= now() and status in ('pending','confirmed')
      order by start_at limit 8`,
  );
  const todayRows = await ctx.db.query(
    `select * from public.bookings
      where start_at >= $1 and start_at < $2 and status in ('pending','confirmed','completed')
      order by start_at`,
    [dayStart, dayEnd],
  );
  const [failed] = await ctx.db.query(
    `select count(*) as n from public.notification_logs where status = 'failed' and notification_type <> 'owner_ack'`,
  );
  return json({
    today: num(counts.today),
    week: num(counts.week),
    pending: num(counts.pending),
    confirmed_upcoming: num(counts.confirmed_upcoming),
    forecast: num(counts.forecast),
    failed_notifications: num(failed.n),
    today_bookings: todayRows.map(mapBooking),
    upcoming: upcoming.map(mapBooking),
  });
}

// -----------------------------------------------------------------------------
// Réservations
// -----------------------------------------------------------------------------
export async function listBookings(ctx: Ctx): Promise<Response> {
  const q = parse(adminBookingsQuerySchema, Object.fromEntries(ctx.url.searchParams));
  const zone = await tz(ctx);
  const where: string[] = [];
  const params: unknown[] = [];
  const add = (sql: string, value: unknown) => {
    params.push(value);
    where.push(sql.replace('?', `$${params.length}`));
  };
  if (q.status) add('b.status = ?::public.booking_status', q.status);
  if (q.from) add('b.start_at >= ?::timestamptz', zonedToUtc(q.from, '00:00', zone));
  if (q.to) add('b.start_at < ?::timestamptz', zonedToUtc(addDays(q.to, 1), '00:00', zone));
  if (q.q) {
    const term = `%${q.q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
    params.push(term);
    const i = params.length;
    where.push(
      `(b.customer_name ilike $${i} or b.artist_name ilike $${i} or b.phone ilike $${i} or b.email ilike $${i} or b.reference ilike $${i})`,
    );
  }
  const whereSql = where.length ? `where ${where.join(' and ')}` : '';
  const [{ total }] = await ctx.db.query<{ total: string }>(`select count(*) as total from public.bookings b ${whereSql}`, params);
  params.push(PAGE_SIZE, (q.page - 1) * PAGE_SIZE);
  const rows = await ctx.db.query(
    `select b.*, (select n.status from public.notification_logs n
                   where n.booking_id = b.id and n.notification_type = 'owner_new_booking' limit 1) as owner_notification_status
       from public.bookings b ${whereSql}
      order by b.start_at desc
      limit $${params.length - 1} offset $${params.length}`,
    params,
  );
  return json({ items: rows.map(mapBooking), total: num(total), page: q.page, page_size: PAGE_SIZE });
}

async function bookingDetail(ctx: Ctx, id: string) {
  const rows = await ctx.db.query('select * from public.bookings where id = $1', [id]);
  if (!rows[0]) throw new HttpError(404, 'booking_not_found');
  const [options, history, notifications] = await Promise.all([
    ctx.db.query('select option_id, option_name, pricing_type, price from public.booking_options where booking_id = $1', [id]),
    ctx.db.query(
      'select from_status, to_status, actor, note, created_at from public.booking_status_history where booking_id = $1 order by created_at, id',
      [id],
    ),
    ctx.db.query('select * from public.notification_logs where booking_id = $1 order by created_at', [id]),
  ]);
  return {
    ...mapBooking(rows[0]),
    options: options.map((o) => ({
      option_id: (o.option_id as string) ?? null,
      option_name: String(o.option_name),
      pricing_type: o.pricing_type as 'hourly' | 'fixed',
      price: num(o.price),
    })),
    history: history.map((h) => ({
      from_status: (h.from_status as BookingStatus) ?? null,
      to_status: h.to_status as BookingStatus,
      actor: String(h.actor),
      note: (h.note as string) ?? null,
      created_at: iso(h.created_at),
    })),
    notifications: notifications.map(mapNotification),
  };
}

const mapNotification = (n: Row) => ({
  id: String(n.id),
  booking_id: (n.booking_id as string) ?? null,
  notification_type: String(n.notification_type),
  recipient: String(n.recipient),
  provider_message_id: (n.provider_message_id as string) ?? null,
  status: String(n.status),
  attempts: num(n.attempts),
  error_code: (n.error_code as string) ?? null,
  error_message: (n.error_message as string) ?? null,
  next_retry_at: isoOrNull(n.next_retry_at),
  created_at: iso(n.created_at),
  updated_at: iso(n.updated_at),
});

export async function getBooking(ctx: Ctx): Promise<Response> {
  return json(await bookingDetail(ctx, ctx.params.id));
}

export async function createAdminBooking(ctx: Ctx): Promise<Response> {
  const input = parse(adminBookingCreateSchema, await readJson(ctx.request));
  const booking = await createBooking(
    ctx.db,
    {
      ...input,
      whatsapp_consent: false,
      admin_notes: input.admin_notes,
      status: input.status,
      total_override: input.total_override ?? null,
    },
    'admin',
    ctx.admin?.id ?? null,
  );
  return json(await bookingDetail(ctx, booking.id), { status: 201 });
}

const ACTION_STATUS: Record<string, BookingStatus> = {
  confirm: 'confirmed',
  reject: 'rejected',
  cancel: 'cancelled',
  complete: 'completed',
};

export async function patchBooking(ctx: Ctx): Promise<Response> {
  const id = ctx.params.id;
  const body = parse(adminBookingPatchSchema, await readJson(ctx.request));
  const actorId = ctx.admin?.id ?? null;

  if (body.action === 'notes') {
    const r = await ctx.db.query('update public.bookings set admin_notes = $2 where id = $1 returning id', [id, body.admin_notes]);
    if (!r[0]) throw new HttpError(404, 'booking_not_found');
  } else if (body.action === 'reschedule') {
    let total: number | null = null;
    if (body.recompute_price) {
      const b = (await ctx.db.query('select service_id, with_engineer from public.bookings where id = $1', [id]))[0];
      if (!b) throw new HttpError(404, 'booking_not_found');
      const svc = b.service_id ? (await ctx.db.query('select * from public.services where id = $1', [b.service_id]))[0] : null;
      if (svc) {
        const opts = await ctx.db.query(
          `select o.* from public.booking_options bo join public.service_options o on o.id = bo.option_id where bo.booking_id = $1`,
          [id],
        );
        total = computePrice({
          service: mapService(svc),
          options: opts.map(mapOption),
          durationMinutes: body.duration_minutes,
          withEngineer: Boolean(b.with_engineer),
        }).total;
      }
    }
    await ctx.db.query('select * from studio_private.reschedule_booking($1, $2::timestamptz, $3::integer, $4::numeric, $5::uuid)', [
      id,
      body.start_at,
      body.duration_minutes,
      total,
      actorId,
    ]);
  } else {
    const allowExpired = body.action === 'confirm' ? body.allow_expired : false;
    try {
      await ctx.db.query(
        'select * from studio_private.transition_booking($1, $2::public.booking_status, $3, $4::uuid, $5, $6::boolean)',
        [id, ACTION_STATUS[body.action], 'admin', actorId, body.note ?? null, allowExpired],
      );
    } catch (err) {
      // L'exception a annulé la transaction : on applique l'expiration séparément.
      if (businessErrorCode(err) === 'booking_expired') await ctx.db.query('select studio_private.expire_pending_bookings()');
      throw err;
    }
    ctx.waitUntil(
      dispatchNotifications(ctx.db, ctx.env, { bookingId: id, origin: ctx.url.origin }).catch((e) =>
        console.error('[notifications]', e),
      ),
    );
  }
  return json(await bookingDetail(ctx, id));
}

export async function postRetryNotification(ctx: Ctx): Promise<Response> {
  const { notification_id } = parse(retrySchema, await readJson(ctx.request));
  const ok = await retryNotification(ctx.db, ctx.env, notification_id, ctx.url.origin);
  if (!ok) throw new HttpError(409, 'invalid_transition', 'Cette notification ne peut pas être renvoyée.');
  const row = (await ctx.db.query('select * from public.notification_logs where id = $1', [notification_id]))[0];
  return json(mapNotification(row));
}

// -----------------------------------------------------------------------------
// Calendrier, blocages, horaires
// -----------------------------------------------------------------------------
export async function getCalendar(ctx: Ctx): Promise<Response> {
  const from = ctx.url.searchParams.get('from');
  const to = ctx.url.searchParams.get('to');
  if (!from || !to || !/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
    throw new HttpError(400, 'validation_error', 'Paramètres from/to requis (AAAA-MM-JJ)');
  }
  const zone = await tz(ctx);
  const start = zonedToUtc(from, '00:00', zone);
  const end = zonedToUtc(addDays(to, 1), '00:00', zone);
  const [bookings, blocked] = await Promise.all([
    ctx.db.query(
      `select * from public.bookings where start_at < $2 and end_at > $1 and status <> 'rejected' order by start_at`,
      [start, end],
    ),
    ctx.db.query('select * from public.blocked_slots where start_at < $2 and end_at > $1 order by start_at', [start, end]),
  ]);
  return json({
    bookings: bookings.map(mapBooking),
    blocked: blocked.map((b) => ({
      id: String(b.id),
      start_at: iso(b.start_at),
      end_at: iso(b.end_at),
      reason: (b.reason as string) ?? null,
      all_day: Boolean(b.all_day),
    })),
    opening_hours: await loadOpeningHours(ctx.db),
  });
}

export async function postBlockedSlot(ctx: Ctx): Promise<Response> {
  const input = parse(blockedSlotSchema, await readJson(ctx.request));
  const rows = await ctx.db.query(
    'select * from studio_private.create_blocked_slot($1::timestamptz, $2::timestamptz, $3, $4::boolean, $5::uuid, $6::boolean)',
    [input.start_at, input.end_at, input.reason, input.all_day, ctx.admin?.id ?? null, input.force],
  );
  const b = rows[0];
  return json({ id: String(b.id), start_at: iso(b.start_at), end_at: iso(b.end_at), reason: b.reason ?? null, all_day: Boolean(b.all_day) }, { status: 201 });
}

export async function deleteBlockedSlot(ctx: Ctx): Promise<Response> {
  const r = await ctx.db.query('delete from public.blocked_slots where id = $1 returning id', [ctx.params.id]);
  if (!r[0]) throw new HttpError(404, 'not_found');
  return json({ ok: true });
}

export async function putOpeningHours(ctx: Ctx): Promise<Response> {
  const hours = parse(openingHoursSchema, await readJson(ctx.request));
  for (const h of hours) {
    await ctx.db.query(
      `insert into public.opening_hours (day_of_week, opening_time, closing_time, is_closed)
       values ($1, $2::time, $3::time, $4)
       on conflict (day_of_week) do update set opening_time = excluded.opening_time,
         closing_time = excluded.closing_time, is_closed = excluded.is_closed`,
      [h.day_of_week, h.opening_time, h.closing_time, h.is_closed],
    );
  }
  await purgeSiteCache();
  return json(await loadOpeningHours(ctx.db));
}

// -----------------------------------------------------------------------------
// Contenu (prestations, options, équipements, galerie, portfolio)
// -----------------------------------------------------------------------------
function contentTable(ctx: Ctx): ContentTable {
  const t = ctx.params.table as ContentTable;
  if (!CONTENT_TABLES.includes(t)) throw new HttpError(404, 'not_found');
  return t;
}

const ORDER_BY: Record<ContentTable, string> = {
  services: 'display_order, name',
  service_options: 'service_id, display_order, name',
  equipment: 'display_order, name',
  gallery: 'display_order',
  portfolio: 'display_order, title',
};

export async function listContent(ctx: Ctx): Promise<Response> {
  const table = contentTable(ctx);
  if (table === 'services') return json(await loadServices(ctx.db, false));
  const rows = await ctx.db.query(`select * from public.${table} order by ${ORDER_BY[table]}`);
  return json(rows.map((r) => (table === 'service_options' ? mapOption(r) : normalizeRow(r))));
}

function normalizeRow(r: Row): Row {
  const out: Row = {};
  for (const [k, v] of Object.entries(r)) out[k] = v instanceof Date ? v.toISOString() : v;
  return out;
}

export async function createContent(ctx: Ctx): Promise<Response> {
  const table = contentTable(ctx);
  const data = parse(contentSchemas[table], await readJson(ctx.request)) as Row;
  const cols = Object.keys(data);
  const rows = await ctx.db.query(
    `insert into public.${table} (${cols.join(', ')}) values (${cols.map((_, i) => `$${i + 1}`).join(', ')}) returning *`,
    cols.map((c) => data[c]),
  );
  await purgeSiteCache();
  return json(normalizeRow(rows[0]), { status: 201 });
}

export async function updateContent(ctx: Ctx): Promise<Response> {
  const table = contentTable(ctx);
  const raw = (await readJson(ctx.request)) as Row;
  const parsed = parse(contentSchemas[table].partial(), raw) as Row;
  // Seuls les champs réellement envoyés sont modifiés (pas de valeurs par défaut implicites).
  const cols = Object.keys(parsed).filter((k) => k in raw);
  if (cols.length === 0) throw new HttpError(400, 'validation_error', 'Aucun champ à modifier');
  const rows = await ctx.db.query(
    `update public.${table} set ${cols.map((c, i) => `${c} = $${i + 2}`).join(', ')} where id = $1 returning *`,
    [ctx.params.id, ...cols.map((c) => parsed[c])],
  );
  if (!rows[0]) throw new HttpError(404, 'not_found');
  await purgeSiteCache();
  return json(normalizeRow(rows[0]));
}

export async function deleteContent(ctx: Ctx): Promise<Response> {
  const table = contentTable(ctx);
  const rows = await ctx.db.query(`delete from public.${table} where id = $1 returning id`, [ctx.params.id]);
  if (!rows[0]) throw new HttpError(404, 'not_found');
  await purgeSiteCache();
  return json({ ok: true });
}

// -----------------------------------------------------------------------------
// Paramètres
// -----------------------------------------------------------------------------
export async function getSettings(ctx: Ctx): Promise<Response> {
  const [settings, opening_hours] = await Promise.all([loadSettings(ctx.db, true), loadOpeningHours(ctx.db)]);
  return json({ settings, opening_hours });
}

export async function putSetting(ctx: Ctx): Promise<Response> {
  const key = ctx.params.key as SettingsKey;
  if (!(key in settingsSchemas)) throw new HttpError(404, 'not_found');
  const value = parse(settingsSchemas[key], await readJson(ctx.request, 128 * 1024));
  await ctx.db.query(
    `insert into public.site_settings (key, value, is_public) values ($1, $2::text::jsonb, $3)
     on conflict (key) do update set value = excluded.value, is_public = excluded.is_public`,
    [key, JSON.stringify(value), !PRIVATE_SETTINGS.includes(key)],
  );
  await purgeSiteCache();
  return json({ key, value });
}

export async function postUpload(ctx: Ctx): Promise<Response> {
  const length = Number(ctx.request.headers.get('content-length') ?? 0);
  if (length > 9 * 1024 * 1024) throw new HttpError(413, 'invalid_file', 'Fichier supérieur à 8 Mo.');
  const form = await ctx.request.formData();
  const file = form.get('file');
  if (!file || typeof file === 'string') throw new HttpError(400, 'invalid_file');
  const folder = String(form.get('folder') ?? 'general');
  return json(await uploadMedia(ctx.env, file as File, folder), { status: 201 });
}

// -----------------------------------------------------------------------------
// Export iCalendar
// -----------------------------------------------------------------------------
export async function getCalendarIcs(ctx: Ctx): Promise<Response> {
  const from = ctx.url.searchParams.get('from') ?? undefined;
  const to = ctx.url.searchParams.get('to') ?? undefined;
  const valid = (d?: string) => d === undefined || /^\d{4}-\d{2}-\d{2}$/.test(d);
  if (!valid(from) || !valid(to)) throw new HttpError(400, 'validation_error', 'Dates attendues au format AAAA-MM-JJ');
  const body = await buildExport(ctx.db, ctx.env, ctx.url.origin, { from, to });
  return icsResponse(body, 'reservations.ics');
}

export async function getCalendarFeed(ctx: Ctx): Promise<Response> {
  const token = await getFeedToken(ctx.db);
  return json({ url: token ? feedUrl(ctx.env, ctx.url.origin, token) : null });
}

/** Active (ou régénère) le lien d'abonnement : l'ancien lien cesse de fonctionner. */
export async function postCalendarFeed(ctx: Ctx): Promise<Response> {
  const token = newFeedToken();
  await setFeedToken(ctx.db, token);
  return json({ url: feedUrl(ctx.env, ctx.url.origin, token) });
}

export async function deleteCalendarFeed(ctx: Ctx): Promise<Response> {
  await setFeedToken(ctx.db, null);
  return json({ url: null });
}
