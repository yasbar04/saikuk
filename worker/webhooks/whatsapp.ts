// Webhook WhatsApp Business (Meta).
// GET  : vérification de l'abonnement (hub.mode / hub.verify_token / hub.challenge)
// POST : réponses du propriétaire (boutons Accepter / Refuser ou texte) et
//        statuts de remise des messages envoyés.
import type { Ctx } from '../lib/context';
import { businessErrorCode, type Db } from '../lib/db';
import { digits, json, safeEqual } from '../lib/http';
import type { Env } from '../env';
import { ACCEPT_PREFIX, REJECT_PREFIX, verifySignature } from '../services/whatsapp';
import { dispatchNotifications, messageContext, sendOwnerAck } from '../services/notifications';
import { formatDateLong, formatTimeH } from '../../shared/time';
import { STATUS_LABELS } from '../../shared/status';
import type { BookingStatus } from '../../shared/types';

export function verifyWebhook(ctx: Ctx): Response {
  const mode = ctx.url.searchParams.get('hub.mode');
  const token = ctx.url.searchParams.get('hub.verify_token') ?? '';
  const challenge = ctx.url.searchParams.get('hub.challenge') ?? '';
  const expected = ctx.env.WHATSAPP_VERIFY_TOKEN;
  if (mode === 'subscribe' && expected && safeEqual(token, expected)) {
    return new Response(challenge, { status: 200, headers: { 'content-type': 'text/plain' } });
  }
  return new Response('Forbidden', { status: 403 });
}

interface WaMessage {
  id: string;
  from?: string;
  type: string;
  context?: { id?: string };
  button?: { payload?: string; text?: string };
  interactive?: { type?: string; button_reply?: { id?: string; title?: string } };
  text?: { body?: string };
}
interface WaStatus {
  id: string;
  status: string;
  errors?: { code?: number; title?: string; message?: string; error_data?: { details?: string } }[];
}
interface WaValue {
  contacts?: { wa_id?: string }[];
  messages?: WaMessage[];
  statuses?: WaStatus[];
}
interface WaPayload {
  object?: string;
  entry?: { changes?: { field?: string; value?: WaValue }[] }[];
}

type Action = { kind: 'accept' | 'reject'; bookingId?: string; reference?: string; contextId?: string };

export function parseOwnerAction(msg: WaMessage): Action | null {
  const contextId = msg.context?.id;
  const fromPayload = (payload?: string, label?: string): Action | null => {
    if (payload?.startsWith(ACCEPT_PREFIX)) return { kind: 'accept', bookingId: payload.slice(ACCEPT_PREFIX.length), contextId };
    if (payload?.startsWith(REJECT_PREFIX)) return { kind: 'reject', bookingId: payload.slice(REJECT_PREFIX.length), contextId };
    const l = (label ?? payload ?? '').trim().toLowerCase();
    if (/^accepter|^accept/.test(l)) return { kind: 'accept', contextId };
    if (/^refuser|^refuse|^reject/.test(l)) return { kind: 'reject', contextId };
    return null;
  };
  if (msg.type === 'button') return fromPayload(msg.button?.payload, msg.button?.text);
  if (msg.type === 'interactive' && msg.interactive?.type === 'button_reply') {
    return fromPayload(msg.interactive.button_reply?.id, msg.interactive.button_reply?.title);
  }
  if (msg.type === 'text') {
    const m = /^\s*(accepter|accept|ok|refuser|refuse)\s+([A-Z0-9]{2,12}-\d{1,10})\s*$/i.exec(msg.text?.body ?? '');
    if (m) return { kind: /^ref/i.test(m[1]) ? 'reject' : 'accept', reference: m[2].toUpperCase() };
  }
  return null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function resolveBooking(db: Db, action: Action) {
  if (action.bookingId && UUID_RE.test(action.bookingId)) {
    const r = await db.query('select id, reference, status, start_at, end_at from public.bookings where id = $1', [action.bookingId]);
    if (r[0]) return r[0];
  }
  if (action.reference) {
    const r = await db.query('select id, reference, status, start_at, end_at from public.bookings where reference = $1', [action.reference]);
    if (r[0]) return r[0];
  }
  if (action.contextId) {
    const r = await db.query(
      `select b.id, b.reference, b.status, b.start_at, b.end_at
         from public.notification_logs n join public.bookings b on b.id = n.booking_id
        where n.provider_message_id = $1 limit 1`,
      [action.contextId],
    );
    if (r[0]) return r[0];
  }
  return null;
}

async function handleOwnerMessage(ctx: Ctx, msg: WaMessage, contactWaId?: string): Promise<void> {
  const { db, env } = ctx;
  const sender = digits(msg.from ?? contactWaId);
  const owner = digits(env.WHATSAPP_ADMIN_PHONE_NUMBER);
  // Seul le numéro du propriétaire peut accepter ou refuser une réservation.
  if (!owner || !sender || !safeEqual(sender, owner)) {
    console.warn('[webhook] message ignoré : expéditeur non autorisé');
    return;
  }
  const action = parseOwnerAction(msg);
  if (!action) return;

  const booking = await resolveBooking(db, action);
  if (!booking) {
    await sendOwnerAck(db, env, null, '⚠️ Réservation introuvable. Utilisez l’espace administrateur.');
    return;
  }
  const mc = await messageContext(db, env, ctx.url.origin);
  const ref = String(booking.reference);
  const when = `${formatDateLong(booking.start_at as string, mc.timezone, mc.locale)}, ${formatTimeH(
    booking.start_at as string,
    mc.timezone,
  )} – ${formatTimeH(booking.end_at as string, mc.timezone)}`;
  const target: BookingStatus = action.kind === 'accept' ? 'confirmed' : 'rejected';

  try {
    await db.query('select * from studio_private.transition_booking($1, $2::public.booking_status, $3, null, $4, false)', [
      booking.id,
      target,
      'whatsapp',
      'Réponse WhatsApp du propriétaire',
    ]);
    await sendOwnerAck(
      db,
      env,
      String(booking.id),
      target === 'confirmed' ? `✅ Réservation ${ref} confirmée (${when}).` : `❌ Réservation ${ref} refusée. Le créneau est libéré.`,
    );
    await dispatchNotifications(db, env, { bookingId: String(booking.id), origin: ctx.url.origin });
  } catch (err) {
    const code = businessErrorCode(err);
    if (!code) throw err;
    // L'exception a annulé la transaction : on applique l'expiration séparément.
    if (code === 'booking_expired') await db.query('select studio_private.expire_pending_bookings()');
    const current = (await db.query<{ status: BookingStatus }>('select status from public.bookings where id = $1', [booking.id]))[0]
      ?.status;
    const label = current ? STATUS_LABELS[current] : '';
    const messages: Record<string, string> = {
      already_in_status: `ℹ️ Réservation ${ref} déjà ${label.toLowerCase()}.`,
      booking_expired: `⚠️ La demande ${ref} a expiré. Vérifiez la disponibilité et confirmez-la depuis l’administration : ${mc.adminUrl}?booking=${booking.id}`,
      invalid_transition: `ℹ️ Réservation ${ref} : statut actuel « ${label} », action impossible.`,
      slot_unavailable: `⚠️ Le créneau de ${ref} n’est plus disponible.`,
      slot_blocked: `⚠️ Le créneau de ${ref} est bloqué dans le calendrier.`,
    };
    await sendOwnerAck(db, env, String(booking.id), messages[code] ?? `⚠️ Action impossible pour ${ref}.`);
  }
}

const STATUS_RANK: Record<string, number> = { pending: 0, sending: 1, sent: 2, delivered: 3, read: 4 };

async function handleStatus(db: Db, s: WaStatus): Promise<void> {
  if (!['sent', 'delivered', 'read', 'failed'].includes(s.status)) return;
  const err = s.errors?.[0];
  if (s.status === 'failed') {
    await db.query(
      `update public.notification_logs set status = 'failed', error_code = $2, error_message = $3, next_retry_at = null
        where provider_message_id = $1`,
      [s.id, err?.code ? String(err.code) : 'failed', [err?.title, err?.message, err?.error_data?.details].filter(Boolean).join(' — ').slice(0, 500) || null],
    );
    return;
  }
  // Progression uniquement vers l'avant (sent < delivered < read).
  const rank = STATUS_RANK[s.status];
  await db.query(
    `update public.notification_logs set status = $2
      where provider_message_id = $1
        and status <> 'failed'
        and (case status when 'pending' then 0 when 'sending' then 1 when 'sent' then 2 when 'delivered' then 3 when 'read' then 4 else 5 end) < $3`,
    [s.id, s.status, rank],
  );
}

/** Déduplication : true si l'événement a déjà été traité. */
async function alreadyProcessed(db: Db, id: string): Promise<boolean> {
  return (await db.query('select 1 from public.webhook_events where id = $1', [id])).length > 0;
}
async function markProcessed(db: Db, id: string, kind: string): Promise<void> {
  await db.query('insert into public.webhook_events (id, kind) values ($1, $2) on conflict do nothing', [id, kind]);
}

export async function receiveWebhook(ctx: Ctx): Promise<Response> {
  const raw = await ctx.request.text();
  if (raw.length > 512 * 1024) return new Response('Payload too large', { status: 413 });

  const valid = await verifySignature(ctx.env.META_APP_SECRET, raw, ctx.request.headers.get('x-hub-signature-256'));
  if (!valid) return new Response('Invalid signature', { status: 401 });

  let payload: WaPayload;
  try {
    payload = JSON.parse(raw) as WaPayload;
  } catch {
    return new Response('Bad Request', { status: 400 });
  }
  if (payload.object !== 'whatsapp_business_account') return json({ ok: true });

  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      if (change.field !== 'messages' || !change.value) continue;
      const value = change.value;
      for (const msg of value.messages ?? []) {
        const key = `msg:${msg.id}`;
        if (await alreadyProcessed(ctx.db, key)) continue;
        await handleOwnerMessage(ctx, msg, value.contacts?.[0]?.wa_id);
        await markProcessed(ctx.db, key, 'message');
      }
      for (const status of value.statuses ?? []) {
        const key = `status:${status.id}:${status.status}`;
        if (await alreadyProcessed(ctx.db, key)) continue;
        await handleStatus(ctx.db, status);
        await markProcessed(ctx.db, key, 'status');
      }
    }
  }
  return json({ ok: true });
}

export type { Env };
