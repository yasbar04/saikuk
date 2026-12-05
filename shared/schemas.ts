// Schémas de validation Zod partagés. Le serveur valide systématiquement ;
// le navigateur réutilise les mêmes règles pour afficher les erreurs tôt.
import { z } from 'zod';

const trimmed = (max: number) => z.string().trim().max(max);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));

/** Numéro international E.164 : « +33 6 12 34 56 78 » → « +33612345678 ». */
export const phoneSchema = z
  .string()
  .transform((v) => v.replace(/[\s.\-()]/g, ''))
  .pipe(z.string().regex(/^\+[1-9]\d{6,14}$/, 'Numéro international invalide (ex. +33612345678)'));

/** URL https ou chemin local (/images/...). Interdit javascript:, data:, etc. */
export const urlOrPath = z
  .string()
  .trim()
  .max(1000)
  .refine((v) => /^https:\/\/[^\s<>"']+$/i.test(v) || /^\/[\w\-./%]+$/.test(v), 'URL https ou chemin /… attendu');

const nullableUrl = urlOrPath.nullable().optional().or(z.literal('').transform(() => null));

const isoDateTime = z.iso.datetime({ offset: true });
const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date attendue au format AAAA-MM-JJ');
const timeOnly = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(:00)?$/, 'Heure attendue au format HH:MM');

// -----------------------------------------------------------------------------
// Réservation publique
// -----------------------------------------------------------------------------
export const bookingRequestSchema = z.object({
  service_id: z.uuid(),
  start_at: isoDateTime,
  duration_minutes: z.number().int().min(15).max(1440),
  with_engineer: z.boolean().default(false),
  option_ids: z.array(z.uuid()).max(20).default([]),
  customer_name: trimmed(120).min(2, 'Nom requis'),
  artist_name: optionalText(120),
  phone: phoneSchema,
  email: z
    .union([z.literal(''), z.email('Adresse e-mail invalide').max(254)])
    .optional()
    .nullable()
    .transform((v) => (v ? v.toLowerCase() : null)),
  participants: z.number().int().min(1).max(100),
  project_description: optionalText(2000),
  terms_accepted: z.literal(true, { error: 'Vous devez accepter les conditions de réservation' }),
  whatsapp_consent: z.boolean().default(false),
  turnstile_token: z.string().max(4096).optional(),
  // Champ piège anti-robots : doit rester vide.
  website: z.string().max(0).optional(),
});
export type BookingRequest = z.input<typeof bookingRequestSchema>;

export const availabilityQuerySchema = z.object({
  service_id: z.uuid(),
  date: dateOnly,
  duration: z.coerce.number().int().min(15).max(1440),
});

export const availabilityMonthQuerySchema = z.object({
  service_id: z.uuid(),
  from: dateOnly,
  to: dateOnly,
  duration: z.coerce.number().int().min(15).max(1440),
});

// -----------------------------------------------------------------------------
// Administration — réservations
// -----------------------------------------------------------------------------
export const adminBookingCreateSchema = z.object({
  service_id: z.uuid(),
  start_at: isoDateTime,
  duration_minutes: z.number().int().min(15).max(1440),
  with_engineer: z.boolean().default(false),
  option_ids: z.array(z.uuid()).max(20).default([]),
  customer_name: trimmed(120).min(2),
  artist_name: optionalText(120),
  phone: phoneSchema,
  email: z
    .union([z.literal(''), z.email().max(254)])
    .optional()
    .nullable()
    .transform((v) => (v ? v.toLowerCase() : null)),
  participants: z.number().int().min(1).max(100).default(1),
  project_description: optionalText(2000),
  admin_notes: optionalText(5000),
  status: z.enum(['pending', 'confirmed']).default('confirmed'),
  total_override: z.number().min(0).max(1_000_000).nullable().optional(),
});

export const adminBookingPatchSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('confirm'), allow_expired: z.boolean().default(false), note: optionalText(500) }),
  z.object({ action: z.literal('reject'), note: optionalText(500) }),
  z.object({ action: z.literal('cancel'), note: optionalText(500) }),
  z.object({ action: z.literal('complete'), note: optionalText(500) }),
  z.object({
    action: z.literal('reschedule'),
    start_at: isoDateTime,
    duration_minutes: z.number().int().min(15).max(1440),
    recompute_price: z.boolean().default(true),
  }),
  z.object({ action: z.literal('notes'), admin_notes: optionalText(5000) }),
]);

export const adminBookingsQuerySchema = z.object({
  status: z.enum(['pending', 'confirmed', 'rejected', 'cancelled', 'completed', 'expired']).optional(),
  from: dateOnly.optional(),
  to: dateOnly.optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
});

export const blockedSlotSchema = z
  .object({
    start_at: isoDateTime,
    end_at: isoDateTime,
    reason: optionalText(300),
    all_day: z.boolean().default(false),
    force: z.boolean().default(false),
  })
  .refine((v) => new Date(v.end_at) > new Date(v.start_at), { message: 'La fin doit suivre le début', path: ['end_at'] });

export const openingHoursSchema = z
  .array(
    z.object({
      day_of_week: z.number().int().min(1).max(7),
      opening_time: timeOnly,
      closing_time: timeOnly,
      is_closed: z.boolean(),
    }),
  )
  .length(7);

export const retrySchema = z.object({ notification_id: z.uuid() });

// -----------------------------------------------------------------------------
// Administration — contenu
// -----------------------------------------------------------------------------
const money = z.number().min(0).max(100_000);
const order = z.number().int().min(0).max(10_000);

export const contentSchemas = {
  services: z
    .object({
      name: trimmed(120).min(1),
      description: trimmed(2000).default(''),
      pricing_type: z.enum(['hourly', 'fixed', 'quote']),
      price: money,
      min_duration: z.number().int().min(15).max(1440),
      max_duration: z.number().int().min(15).max(1440),
      engineer_mode: z.enum(['none', 'optional', 'included']),
      engineer_hourly_price: money.default(0),
      engineer_replaces_price: z.boolean().default(false),
      tier_min_duration: z.number().int().min(15).max(1440).nullable().optional().transform((v) => v || null),
      tier_price: money.nullable().optional().transform((v) => (v === undefined ? null : v)),
      booking_mode: z.enum(['slot', 'request']).default('slot'),
      cta_label: optionalText(40),
      equipment_included: optionalText(600),
      image_url: nullableUrl,
      is_active: z.boolean().default(true),
      is_demo: z.boolean().default(false),
      display_order: order.default(0),
    }),
  // La cohérence durée min/max est vérifiée par la contrainte SQL services_duration_range.
  service_options: z.object({
    service_id: z.uuid(),
    name: trimmed(120).min(1),
    description: trimmed(500).default(''),
    price: money,
    pricing_type: z.enum(['hourly', 'fixed']),
    is_active: z.boolean().default(true),
    display_order: order.default(0),
  }),
  equipment: z.object({
    category: trimmed(60).min(1),
    name: trimmed(120).min(1),
    brand: optionalText(80),
    model: optionalText(120),
    description: optionalText(600),
    image_url: nullableUrl,
    display_order: order.default(0),
    is_active: z.boolean().default(true),
    is_demo: z.boolean().default(false),
  }),
  gallery: z.object({
    image_url: urlOrPath,
    alt_text: trimmed(300).default(''),
    category: optionalText(60),
    display_order: order.default(0),
    is_active: z.boolean().default(true),
    is_demo: z.boolean().default(false),
  }),
  portfolio: z.object({
    title: trimmed(160).min(1),
    artist: optionalText(120),
    description: optionalText(600),
    media_url: z.url({ protocol: /^https$/ }).max(1000),
    media_type: z.enum(['spotify', 'soundcloud', 'youtube', 'audio']),
    image_url: nullableUrl,
    display_order: order.default(0),
    is_active: z.boolean().default(true),
  }),
} as const;
export type ContentTable = keyof typeof contentSchemas;
export const CONTENT_TABLES = Object.keys(contentSchemas) as ContentTable[];

// -----------------------------------------------------------------------------
// Administration — paramètres
// -----------------------------------------------------------------------------
const nullableText = (max: number) => z.string().trim().max(max).nullable().optional().transform((v) => v || null);

export const settingsSchemas = {
  studio: z.object({
    name: trimmed(60).min(1),
    logo_url: nullableUrl,
    tagline: trimmed(160),
    description: trimmed(1000),
    city: trimmed(120),
  }),
  hero: z.object({
    title_line1: trimmed(80),
    title_line2: trimmed(80),
    text: trimmed(400),
    image_url: nullableUrl,
    image_mobile_url: nullableUrl,
    video_url: nullableUrl,
    poster_url: nullableUrl,
  }),
  about: z.object({
    title: trimmed(120),
    intro: trimmed(1500),
    pillars: z.array(z.object({ title: trimmed(60), text: trimmed(400) })).max(8),
    images: z.array(urlOrPath).max(4),
  }),
  contact: z.object({
    address: trimmed(300),
    phone: nullableText(30),
    email: z.union([z.literal(''), z.email()]).nullable().optional().transform((v) => v || null),
    whatsapp: nullableText(30),
    instagram: nullableUrl,
    tiktok: nullableUrl,
    maps_query: nullableText(300),
  }),
  timezone: z.string().refine((tz) => {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: tz });
      return true;
    } catch {
      return false;
    }
  }, 'Fuseau horaire IANA invalide (ex. Europe/Paris)'),
  currency: z.string().regex(/^[A-Z]{3}$/, 'Code devise ISO 4217 (ex. EUR)'),
  locale: z.string().regex(/^[a-z]{2}-[A-Z]{2}$/),
  theme: z.object({ accent: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Couleur hexadécimale (#RRGGBB)') }),
  sections: z.object({ portfolio_enabled: z.boolean() }),
  booking: z.object({
    slot_step_minutes: z.number().int().min(15).max(240),
    duration_step_minutes: z.number().int().min(15).max(240),
    buffer_minutes: z.number().int().min(0).max(240),
    pending_expiry_minutes: z.number().int().min(15).max(60 * 24 * 14),
    min_notice_minutes: z.number().int().min(0).max(60 * 24 * 14),
    max_days_ahead: z.number().int().min(1).max(730),
    max_participants: z.number().int().min(1).max(100),
    max_duration_minutes: z.number().int().min(15).max(1440),
    max_pending_per_phone: z.number().int().min(1).max(20),
    reference_prefix: z.string().regex(/^[A-Z0-9]{2,12}$/, '2 à 12 lettres majuscules ou chiffres'),
    default_country_code: z.string().regex(/^\+[1-9]\d{0,3}$/),
  }),
  legal: z.object({ notice: trimmed(20000), privacy: trimmed(20000), terms: trimmed(20000) }),
  seo: z.object({
    title: trimmed(120),
    description: trimmed(300),
    site_url: z.url({ protocol: /^https$/ }),
    og_image: nullableUrl,
  }),
  notifications: z.object({ customer_enabled: z.boolean() }),
  privacy: z.object({ retention_months: z.number().int().min(1).max(120) }),
} as const;
export type SettingsKey = keyof typeof settingsSchemas;
export const PRIVATE_SETTINGS: SettingsKey[] = ['notifications', 'privacy'];
