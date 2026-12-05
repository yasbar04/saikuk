// Envoi des notifications enregistrées dans notification_logs (boîte d'envoi).
// - « Claim » atomique d'une ligne avant envoi : protège contre les envois multiples
//   même si la tâche planifiée et une requête tournent en parallèle.
// - Nouvelles tentatives automatiques pour les erreurs temporaires uniquement.
// - Une erreur d'envoi ne touche jamais à la réservation.
import type { Env } from '../env';
import type { Db } from '../lib/db';
import { mapBooking, loadSettings } from './site';
import { buildCustomerPayload, buildOwnerPayload, isWhatsAppLive, sendWhatsApp, textPayload, type MessageContext } from './whatsapp';
import type { AdminBooking } from '../../shared/types';

export const MAX_ATTEMPTS = 5;
const BACKOFF_MINUTES = [1, 5, 15, 60, 180];

export async function messageContext(db: Db, env: Env, requestOrigin?: string): Promise<MessageContext> {
  const settings = await loadSettings(db);
  const base = (env.PUBLIC_SITE_URL || requestOrigin || settings.seo?.site_url || '').replace(/\/$/, '');
  return {
    studioName: settings.studio?.name ?? 'STUDIO',
    timezone: settings.timezone ?? 'Europe/Paris',
    locale: settings.locale ?? 'fr-FR',
    adminUrl: `${base}/admin`,
  };
}

async function loadBooking(db: Db, id: string): Promise<AdminBooking | null> {
  const rows = await db.query('select * from public.bookings where id = $1', [id]);
  return rows[0] ? mapBooking(rows[0]) : null;
}

interface DispatchOptions {
  bookingId?: string;
  notificationId?: string;
  origin?: string;
}

export async function dispatchNotifications(db: Db, env: Env, opts: DispatchOptions = {}): Promise<number> {
  const params: unknown[] = [MAX_ATTEMPTS];
  let filter = '';
  if (opts.bookingId) {
    params.push(opts.bookingId);
    filter += ` and booking_id = $${params.length}`;
  }
  if (opts.notificationId) {
    params.push(opts.notificationId);
    filter += ` and id = $${params.length}`;
  }
  const candidates = await db.query<{ id: string }>(
    `select id from public.notification_logs
      where notification_type <> 'owner_ack'
        and attempts < $1
        and (status = 'pending' or (status = 'failed' and next_retry_at is not null and next_retry_at <= now()))
        ${filter}
      order by created_at limit 20`,
    params,
  );
  if (candidates.length === 0) return 0;

  const ctx = await messageContext(db, env, opts.origin);
  const customerEnabled = Boolean((await loadSettings(db, true)).notifications?.customer_enabled);
  let sent = 0;

  for (const { id } of candidates) {
    // Claim atomique
    const claimed = await db.query<{ id: string; booking_id: string; notification_type: string; attempts: number }>(
      `update public.notification_logs
          set status = 'sending', attempts = attempts + 1, next_retry_at = null
        where id = $1 and status in ('pending', 'failed')
        returning id, booking_id, notification_type, attempts`,
      [id],
    );
    const log = claimed[0];
    if (!log) continue;

    const booking = log.booking_id ? await loadBooking(db, log.booking_id) : null;
    let payload: Record<string, unknown> | null = null;
    let permanentError: string | null = null;

    if (!booking) {
      permanentError = 'Réservation introuvable';
    } else if (log.notification_type === 'owner_new_booking') {
      if (!env.WHATSAPP_ADMIN_PHONE_NUMBER && env.WHATSAPP_ENABLED === 'true') {
        permanentError = 'WHATSAPP_ADMIN_PHONE_NUMBER non configuré';
      } else {
        payload = buildOwnerPayload(env, booking, ctx);
      }
    } else if (log.notification_type === 'customer_confirmed' || log.notification_type === 'customer_rejected') {
      if (!customerEnabled) permanentError = 'Notifications clients désactivées';
      else if (!booking.customer_whatsapp_consent || !booking.phone) permanentError = 'Pas de consentement client';
      else {
        payload = buildCustomerPayload(env, booking, ctx, log.notification_type);
        if (!payload) permanentError = 'Modèle WhatsApp client non configuré';
      }
    }

    if (!payload) {
      await db.query(
        `update public.notification_logs set status = 'failed', error_code = 'not_sendable', error_message = $2 where id = $1`,
        [log.id, permanentError],
      );
      continue;
    }

    const recipient = String(payload.to ?? '');
    const result = await sendWhatsApp(env, payload);
    if (result.ok) {
      sent++;
      await db.query(
        `update public.notification_logs
            set status = $2, provider_message_id = $3, recipient = $4, error_code = null, error_message = null
          where id = $1`,
        [log.id, result.simulated ? 'simulated' : 'sent', result.messageId, recipient || 'simulation'],
      );
    } else {
      const retry = result.transient && log.attempts < MAX_ATTEMPTS;
      const delay = BACKOFF_MINUTES[Math.min(log.attempts - 1, BACKOFF_MINUTES.length - 1)];
      await db.query(
        `update public.notification_logs
            set status = 'failed', error_code = $2, error_message = $3, recipient = $4,
                next_retry_at = case when $5::boolean then now() + make_interval(mins => $6::integer) else null end
          where id = $1`,
        [log.id, result.code, result.message, recipient, retry, delay],
      );
      console.warn(`[WhatsApp] échec ${log.notification_type} (${result.code}) : ${result.message}`);
    }
  }
  return sent;
}

/** Renvoi manuel depuis l'administration (y compris erreurs non temporaires). */
export async function retryNotification(db: Db, env: Env, notificationId: string, origin?: string) {
  const rows = await db.query(
    `update public.notification_logs
        set status = 'failed', next_retry_at = now(),
            attempts = least(attempts, ${MAX_ATTEMPTS - 1})
      where id = $1 and (status = 'failed' or (status = 'sending' and updated_at < now() - interval '5 minutes'))
      returning id`,
    [notificationId],
  );
  if (rows.length === 0) return false;
  await dispatchNotifications(db, env, { notificationId, origin });
  return true;
}

/** Remet en file les envois bloqués (Worker interrompu pendant l'envoi). */
export async function resetStuckNotifications(db: Db): Promise<void> {
  await db.query(
    `update public.notification_logs
        set status = 'failed', next_retry_at = now(), error_code = 'interrupted', error_message = 'Envoi interrompu'
      where status = 'sending' and updated_at < now() - interval '5 minutes'`,
  );
}

/** Accusé de réception libre envoyé au propriétaire après sa réponse (fenêtre de 24 h ouverte). */
export async function sendOwnerAck(db: Db, env: Env, bookingId: string | null, body: string): Promise<void> {
  // Depuis le 1er octobre 2026, Meta facture aussi les messages libres envoyés
  // dans la fenêtre de 24 h : l'accusé de réception réel est donc facultatif.
  if (isWhatsAppLive(env) && env.WHATSAPP_OWNER_ACK_ENABLED !== 'true') {
    console.log('[WhatsApp] accusé de réception non envoyé (WHATSAPP_OWNER_ACK_ENABLED≠true) :', body);
    return;
  }
  const to = env.WHATSAPP_ADMIN_PHONE_NUMBER ?? '';
  const result = await sendWhatsApp(env, textPayload(to, body));
  await db.query(
    `insert into public.notification_logs
       (booking_id, notification_type, recipient, status, attempts, provider_message_id, error_code, error_message)
     values ($1, 'owner_ack', $2, $3, 1, $4, $5, $6)`,
    [
      bookingId,
      to || 'simulation',
      result.ok ? (result.simulated ? 'simulated' : 'sent') : 'failed',
      result.ok ? result.messageId : null,
      result.ok ? null : result.code,
      result.ok ? null : result.message,
    ],
  );
}
