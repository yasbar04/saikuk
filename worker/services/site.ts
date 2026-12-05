// Chargement du contenu public du site et des paramètres.
import type {
  AdminBooking,
  Equipment,
  GalleryItem,
  OpeningHour,
  PortfolioItem,
  PrivateSettings,
  Service,
  ServiceOption,
  SiteData,
  SiteSettings,
} from '../../shared/types';
import { type Db, type Row, iso, isoOrNull, num } from '../lib/db';

export const mapOption = (r: Row): ServiceOption => ({
  id: String(r.id),
  service_id: String(r.service_id),
  name: String(r.name),
  description: String(r.description ?? ''),
  price: num(r.price),
  pricing_type: r.pricing_type as ServiceOption['pricing_type'],
  is_active: Boolean(r.is_active),
  display_order: num(r.display_order),
});

export const mapService = (r: Row, options: ServiceOption[] = []): Service => ({
  id: String(r.id),
  name: String(r.name),
  description: String(r.description ?? ''),
  pricing_type: r.pricing_type as Service['pricing_type'],
  price: num(r.price),
  min_duration: num(r.min_duration),
  max_duration: num(r.max_duration),
  engineer_mode: r.engineer_mode as Service['engineer_mode'],
  engineer_hourly_price: num(r.engineer_hourly_price),
  engineer_replaces_price: Boolean(r.engineer_replaces_price),
  tier_min_duration: r.tier_min_duration == null ? null : num(r.tier_min_duration),
  tier_price: r.tier_price == null ? null : num(r.tier_price),
  booking_mode: ((r.booking_mode as string) ?? 'slot') as Service['booking_mode'],
  cta_label: (r.cta_label as string) ?? null,
  equipment_included: (r.equipment_included as string) ?? null,
  image_url: (r.image_url as string) ?? null,
  is_active: Boolean(r.is_active),
  is_demo: Boolean(r.is_demo),
  display_order: num(r.display_order),
  options: options.filter((o) => o.service_id === r.id),
});

export const mapBooking = (r: Row): AdminBooking => ({
  id: String(r.id),
  reference: String(r.reference),
  service_id: (r.service_id as string) ?? null,
  service_name: String(r.service_name),
  customer_name: String(r.customer_name),
  artist_name: (r.artist_name as string) ?? null,
  phone: (r.phone as string) ?? null,
  email: (r.email as string) ?? null,
  participants: num(r.participants),
  project_description: (r.project_description as string) ?? null,
  start_at: iso(r.start_at),
  end_at: iso(r.end_at),
  duration_minutes: num(r.duration_minutes),
  with_engineer: Boolean(r.with_engineer),
  total_price: num(r.total_price),
  currency: String(r.currency).trim(),
  quote_required: Boolean(r.quote_required),
  status: r.status as AdminBooking['status'],
  source: r.source as AdminBooking['source'],
  customer_whatsapp_consent: Boolean(r.customer_whatsapp_consent),
  expires_at: isoOrNull(r.expires_at),
  admin_notes: (r.admin_notes as string) ?? null,
  created_at: iso(r.created_at),
  updated_at: iso(r.updated_at),
  ...(r.owner_notification_status !== undefined
    ? { owner_notification_status: (r.owner_notification_status as string) ?? null }
    : {}),
});

export async function loadSettings(db: Db, includePrivate = false): Promise<SiteSettings & Partial<PrivateSettings>> {
  const rows = await db.query<{ key: string; value: unknown }>(
    includePrivate
      ? 'select key, value from public.site_settings'
      : 'select key, value from public.site_settings where is_public',
  );
  const out: Record<string, unknown> = {};
  for (const r of rows) out[r.key] = typeof r.value === 'string' ? safeJson(r.value) : r.value;
  return out as unknown as SiteSettings & Partial<PrivateSettings>;
}

function safeJson(v: string): unknown {
  try {
    return JSON.parse(v);
  } catch {
    return v;
  }
}

export async function loadServices(db: Db, onlyActive = true): Promise<Service[]> {
  const where = onlyActive ? 'where is_active' : '';
  const [services, options] = await Promise.all([
    db.query(`select * from public.services ${where} order by display_order, name`),
    db.query(`select * from public.service_options ${where} order by display_order, name`),
  ]);
  const opts = options.map(mapOption);
  return services.map((s) => mapService(s, opts));
}

export async function loadOpeningHours(db: Db): Promise<OpeningHour[]> {
  const rows = await db.query(
    `select day_of_week, to_char(opening_time, 'HH24:MI') as opening_time,
            to_char(closing_time, 'HH24:MI') as closing_time, is_closed
       from public.opening_hours order by day_of_week`,
  );
  return rows.map((r) => ({
    day_of_week: num(r.day_of_week),
    opening_time: String(r.opening_time),
    closing_time: String(r.closing_time),
    is_closed: Boolean(r.is_closed),
  }));
}

export async function loadSiteData(db: Db): Promise<SiteData> {
  const [settings, services, equipment, gallery, portfolio, opening_hours] = await Promise.all([
    loadSettings(db),
    loadServices(db),
    db.query('select * from public.equipment where is_active order by display_order, name'),
    db.query('select * from public.gallery where is_active order by display_order'),
    db.query('select * from public.portfolio where is_active order by display_order, title'),
    loadOpeningHours(db),
  ]);
  const portfolioEnabled = Boolean(settings.sections?.portfolio_enabled);
  return {
    settings,
    services,
    equipment: equipment.map(
      (r): Equipment => ({
        id: String(r.id),
        category: String(r.category),
        name: String(r.name),
        brand: (r.brand as string) ?? null,
        model: (r.model as string) ?? null,
        description: (r.description as string) ?? null,
        image_url: (r.image_url as string) ?? null,
        display_order: num(r.display_order),
        is_active: true,
        is_demo: Boolean(r.is_demo),
      }),
    ),
    gallery: gallery.map(
      (r): GalleryItem => ({
        id: String(r.id),
        image_url: String(r.image_url),
        alt_text: String(r.alt_text ?? ''),
        category: (r.category as string) ?? null,
        display_order: num(r.display_order),
        is_active: true,
        is_demo: Boolean(r.is_demo),
      }),
    ),
    portfolio: portfolioEnabled
      ? portfolio.map(
          (r): PortfolioItem => ({
            id: String(r.id),
            title: String(r.title),
            artist: (r.artist as string) ?? null,
            description: (r.description as string) ?? null,
            media_url: String(r.media_url),
            media_type: r.media_type as PortfolioItem['media_type'],
            image_url: (r.image_url as string) ?? null,
            display_order: num(r.display_order),
            is_active: true,
          }),
        )
      : [],
    opening_hours,
  };
}

// Petit cache en périphérie (Cache API) pour le contenu public.
const CACHE_KEY = 'https://studio-cache.internal/site-data-v1';
const CACHE_TTL = 60;

export async function getSiteDataCached(db: Db): Promise<SiteData> {
  const cache = typeof caches !== 'undefined' ? (caches as unknown as { default?: Cache }).default : undefined;
  if (cache) {
    const hit = await cache.match(CACHE_KEY);
    if (hit) return (await hit.json()) as SiteData;
  }
  const data = await loadSiteData(db);
  if (cache) {
    await cache.put(
      CACHE_KEY,
      new Response(JSON.stringify(data), { headers: { 'cache-control': `public, max-age=${CACHE_TTL}` } }),
    );
  }
  return data;
}

export async function purgeSiteCache(): Promise<void> {
  const cache = typeof caches !== 'undefined' ? (caches as unknown as { default?: Cache }).default : undefined;
  if (cache) await cache.delete(CACHE_KEY);
}
