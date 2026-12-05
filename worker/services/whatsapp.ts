// Client WhatsApp Business Cloud API (API officielle Meta, Graph API).
// Aucune bibliothèque tierce : simples appels HTTPS.
// Mode simulation : si WHATSAPP_ENABLED !== "true" ou si les identifiants sont
// absents, aucun appel n'est fait à Meta ; le message est journalisé.
import type { Env } from '../env';
import { digits } from '../lib/http';
import { formatDateLong, formatDuration, formatPrice, formatTimeH } from '../../shared/time';
import type { AdminBooking } from '../../shared/types';

export const DEFAULT_API_VERSION = 'v26.0';

export type WaResult =
  | { ok: true; messageId: string; simulated: boolean }
  | { ok: false; status: number; code: string; message: string; transient: boolean };

export function isWhatsAppLive(env: Env): boolean {
  return env.WHATSAPP_ENABLED === 'true' && Boolean(env.WHATSAPP_ACCESS_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID);
}

// Codes Meta considérés comme temporaires (nouvelle tentative utile).
const TRANSIENT_CODES = new Set(['1', '2', '4', '17', '341', '80007', '130429', '131000', '131016', '131048', '131056', '133004']);

export function classifyError(httpStatus: number, code: string | undefined): boolean {
  if (httpStatus === 429 || httpStatus >= 500) return true;
  return code ? TRANSIENT_CODES.has(code) : false;
}

export async function sendWhatsApp(env: Env, payload: Record<string, unknown>): Promise<WaResult> {
  if (!isWhatsAppLive(env)) {
    console.log('[WhatsApp SIMULATION] message non envoyé :', JSON.stringify(payload));
    return { ok: true, messageId: `sim-${crypto.randomUUID()}`, simulated: true };
  }
  const version = env.WHATSAPP_API_VERSION || DEFAULT_API_VERSION;
  const url = `https://graph.facebook.com/${version}/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { authorization: `Bearer ${env.WHATSAPP_ACCESS_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', ...payload }),
      signal: AbortSignal.timeout(10_000),
    });
    const data = (await res.json().catch(() => ({}))) as {
      messages?: { id: string }[];
      error?: { message?: string; code?: number; error_data?: { details?: string } };
    };
    if (res.ok && data.messages?.[0]?.id) {
      return { ok: true, messageId: data.messages[0].id, simulated: false };
    }
    const code = data.error?.code !== undefined ? String(data.error.code) : `http_${res.status}`;
    const message = [data.error?.message, data.error?.error_data?.details].filter(Boolean).join(' — ') || res.statusText;
    return { ok: false, status: res.status, code, message: message.slice(0, 500), transient: classifyError(res.status, code) };
  } catch (err) {
    return { ok: false, status: 0, code: 'network_error', message: String((err as Error)?.message ?? err).slice(0, 500), transient: true };
  }
}

/** Les paramètres de modèle Meta ne peuvent contenir ni retour à la ligne, ni tabulation, ni plus de 4 espaces consécutifs, ni être vides. */
export function templateParam(value: string | null | undefined, max = 200): string {
  const cleaned = (value ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/ {4,}/g, '   ')
    .trim();
  if (!cleaned) return '—';
  return cleaned.length > max ? `${cleaned.slice(0, max - 1)}…` : cleaned;
}

export interface MessageContext {
  studioName: string;
  timezone: string;
  locale: string;
  adminUrl: string;
}

export function bookingFields(b: AdminBooking, c: MessageContext) {
  return {
    studio: c.studioName.toUpperCase(),
    reference: b.reference,
    client: b.customer_name,
    artist: b.artist_name ?? '—',
    phone: b.phone ?? '—',
    service: b.service_name,
    date: formatDateLong(b.start_at, c.timezone, c.locale),
    time: `${formatTimeH(b.start_at, c.timezone)} – ${formatTimeH(b.end_at, c.timezone)}`,
    duration: formatDuration(b.duration_minutes),
    participants: String(b.participants),
    engineer: b.with_engineer ? 'Oui' : 'Non',
    total: b.quote_required ? 'Sur devis' : formatPrice(b.total_price, b.currency, c.locale),
    project: b.project_description ?? '—',
    admin_url: `${c.adminUrl}?booking=${b.id}`,
  };
}

/** Texte complet de la notification (utilisé en simulation, en aperçu et sans modèle). */
export function renderOwnerText(b: AdminBooking, c: MessageContext): string {
  const f = bookingFields(b, c);
  return [
    `🎙️ *NOUVELLE RÉSERVATION — ${f.studio}*`,
    '',
    `Référence : ${f.reference}`,
    '',
    `👤 Client : ${f.client}`,
    `🎤 Nom d'artiste : ${f.artist}`,
    `📞 Téléphone : ${f.phone}`,
    `🎵 Prestation : ${f.service}`,
    `📅 Date : ${f.date}`,
    `🕐 Horaire : ${f.time}`,
    `⏱️ Durée : ${f.duration}`,
    `👥 Participants : ${f.participants}`,
    `🎚️ Ingénieur du son : ${f.engineer}`,
    `💰 Montant total : ${f.total}`,
    '',
    `📝 Projet : ${f.project}`,
    `🔗 Détails : ${f.admin_url}`,
    '',
    'Statut : En attente de confirmation.',
    '',
    `Répondez « ACCEPTER ${f.reference} » ou « REFUSER ${f.reference} ».`,
  ].join('\n');
}

export const ACCEPT_PREFIX = 'BOOKING_ACCEPT:';
export const REJECT_PREFIX = 'BOOKING_REJECT:';

/**
 * Notification au propriétaire.
 * Avec modèle approuvé (recommandé) : modèle à paramètres NOMMÉS + 2 boutons
 * de réponse rapide (Accepter / Refuser) dont le payload contient l'id.
 * Sans modèle : message texte (n'est délivré que dans la fenêtre de 24 h
 * ouverte par un message du propriétaire — utile en test uniquement).
 */
export function buildOwnerPayload(env: Env, b: AdminBooking, c: MessageContext): Record<string, unknown> {
  const to = digits(env.WHATSAPP_ADMIN_PHONE_NUMBER);
  const template = env.WHATSAPP_BOOKING_TEMPLATE_NAME;
  if (!template) {
    return { to, type: 'text', text: { preview_url: false, body: renderOwnerText(b, c) } };
  }
  const f = bookingFields(b, c);
  const names = [
    'studio', 'reference', 'client', 'artist', 'phone', 'service', 'date', 'time',
    'duration', 'participants', 'engineer', 'total', 'project', 'admin_url',
  ] as const;
  return {
    to,
    type: 'template',
    template: {
      name: template,
      language: { code: env.WHATSAPP_TEMPLATE_LANGUAGE || 'fr' },
      components: [
        {
          type: 'body',
          parameters: names.map((n) => ({
            type: 'text',
            parameter_name: n,
            text: templateParam(f[n], n === 'project' ? 200 : 120),
          })),
        },
        { type: 'button', sub_type: 'quick_reply', index: '0', parameters: [{ type: 'payload', payload: `${ACCEPT_PREFIX}${b.id}` }] },
        { type: 'button', sub_type: 'quick_reply', index: '1', parameters: [{ type: 'payload', payload: `${REJECT_PREFIX}${b.id}` }] },
      ],
    },
  };
}

/** Notification au client (modèle « utility » approuvé requis). */
export function buildCustomerPayload(
  env: Env,
  b: AdminBooking,
  c: MessageContext,
  kind: 'customer_confirmed' | 'customer_rejected',
): Record<string, unknown> | null {
  const template =
    kind === 'customer_confirmed' ? env.WHATSAPP_CUSTOMER_CONFIRMED_TEMPLATE : env.WHATSAPP_CUSTOMER_REJECTED_TEMPLATE;
  if (!template || !b.phone) return null;
  const f = bookingFields(b, c);
  const params = { customer_name: b.customer_name, studio: c.studioName, reference: f.reference, date: f.date, time: f.time };
  return {
    to: digits(b.phone),
    type: 'template',
    template: {
      name: template,
      language: { code: env.WHATSAPP_TEMPLATE_LANGUAGE || 'fr' },
      components: [
        {
          type: 'body',
          parameters: Object.entries(params).map(([k, v]) => ({ type: 'text', parameter_name: k, text: templateParam(v) })),
        },
      ],
    },
  };
}

export function textPayload(to: string, body: string): Record<string, unknown> {
  return { to: digits(to), type: 'text', text: { preview_url: false, body } };
}

// -----------------------------------------------------------------------------
// Signature des webhooks : X-Hub-Signature-256: sha256=<HMAC-SHA256(app_secret, corps brut)>
// -----------------------------------------------------------------------------
export async function computeSignature(secret: string, rawBody: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
  ]);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(rawBody));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function verifySignature(secret: string | undefined, rawBody: string, header: string | null): Promise<boolean> {
  if (!secret || !header?.startsWith('sha256=')) return false;
  const expected = await computeSignature(secret, rawBody);
  const received = header.slice(7).toLowerCase();
  if (received.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ received.charCodeAt(i);
  return diff === 0;
}
