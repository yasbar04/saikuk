// Point d'entrée du Cloudflare Worker.
// - /api/*                  : API JSON
// - /                       : page d'accueil avec métadonnées SEO + contenu injectés
// - /sitemap.xml, /robots.txt : générés depuis les paramètres
// - tout le reste           : fichiers statiques (Workers Static Assets)
import type { Env } from './env';
import { runScheduled } from './cron';
import { type Ctx, Router } from './lib/context';
import { type Db, dbFromEnv } from './lib/db';
import { HttpError, errorResponse, json } from './lib/http';
import { applySecurityHeaders, assertOrigin, corsHeaders, requireAdmin } from './middleware/security';
import * as admin from './routes/admin';
import * as pub from './routes/public';
import { getSiteDataCached } from './services/site';
import { receiveWebhook, verifyWebhook } from './webhooks/whatsapp';
import type { SiteData } from '../shared/types';

const publicRoutes = new Router()
  .on('GET', '/api/health', () => json({ ok: true }))
  .on('GET', '/api/site', pub.getSite)
  .on('GET', '/api/services', pub.getServices)
  .on('GET', '/api/availability', pub.getAvailability)
  .on('GET', '/api/availability/days', pub.getAvailabilityDays)
  .on('POST', '/api/bookings', pub.postBooking)
  .on('GET', '/api/calendar/:token', pub.getCalendarFeedPublic)
  .on('GET', '/api/webhooks/whatsapp', verifyWebhook)
  .on('POST', '/api/webhooks/whatsapp', receiveWebhook);

const adminRoutes = new Router()
  .on('GET', '/api/admin/me', admin.getMe)
  .on('GET', '/api/admin/dashboard', admin.getDashboard)
  .on('GET', '/api/admin/bookings', admin.listBookings)
  .on('POST', '/api/admin/bookings', admin.createAdminBooking)
  .on('GET', '/api/admin/bookings/:id', admin.getBooking)
  .on('PATCH', '/api/admin/bookings/:id', admin.patchBooking)
  .on('POST', '/api/admin/notifications/retry', admin.postRetryNotification)
  .on('GET', '/api/admin/calendar', admin.getCalendar)
  .on('GET', '/api/admin/calendar.ics', admin.getCalendarIcs)
  .on('GET', '/api/admin/calendar-feed', admin.getCalendarFeed)
  .on('POST', '/api/admin/calendar-feed', admin.postCalendarFeed)
  .on('DELETE', '/api/admin/calendar-feed', admin.deleteCalendarFeed)
  .on('POST', '/api/admin/blocked-slots', admin.postBlockedSlot)
  .on('DELETE', '/api/admin/blocked-slots/:id', admin.deleteBlockedSlot)
  .on('PUT', '/api/admin/opening-hours', admin.putOpeningHours)
  .on('GET', '/api/admin/settings', admin.getSettings)
  .on('PUT', '/api/admin/settings/:key', admin.putSetting)
  .on('POST', '/api/admin/uploads', admin.postUpload)
  .on('GET', '/api/admin/content/:table', admin.listContent)
  .on('POST', '/api/admin/content/:table', admin.createContent)
  .on('PATCH', '/api/admin/content/:table/:id', admin.updateContent)
  .on('DELETE', '/api/admin/content/:table/:id', admin.deleteContent);

export interface Deps {
  db?: Db; // injecté par les tests (PGlite)
}

export async function handleApi(request: Request, env: Env, ectx: Pick<ExecutionContext, 'waitUntil'>, deps: Deps = {}): Promise<Response> {
  const url = new URL(request.url);
  const cors = corsHeaders(request, env, url);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

  const pending: Promise<unknown>[] = [];
  let db: Db | undefined = deps.db;
  const lazyDb: Db = {
    query: (text, params) => {
      db ??= dbFromEnv(env);
      return db.query(text, params);
    },
    close: async () => undefined,
  };

  let response: Response;
  try {
    assertOrigin(request, env, url);
    const isAdmin = url.pathname.startsWith('/api/admin/');
    const found = (isAdmin ? adminRoutes : publicRoutes).match(request.method, url.pathname);
    if (found === null) throw new HttpError(404, 'not_found');
    if (found === 'method') throw new HttpError(405, 'not_found', 'Méthode non autorisée');

    const ctx: Ctx = {
      request,
      env,
      url,
      params: found.params,
      db: lazyDb,
      waitUntil: (p) => pending.push(p),
    };
    if (isAdmin) ctx.admin = await requireAdmin(ctx);
    response = await found.handler(ctx);
  } catch (err) {
    response = errorResponse(err);
  }

  // Fermeture de la connexion après les tâches différées (notifications).
  const finish = Promise.allSettled(pending).then(async () => {
    if (db && !deps.db) await db.close();
  });
  if (deps.db) await finish;
  else ectx.waitUntil(finish);

  const headers = new Headers(response.headers);
  cors.forEach((v, k) => headers.set(k, v));
  headers.set('x-content-type-options', 'nosniff');
  return new Response(response.body, { status: response.status, headers });
}

// -----------------------------------------------------------------------------
// Page d'accueil : injection des métadonnées et du contenu (SEO + rendu immédiat)
// -----------------------------------------------------------------------------
const escapeAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const escapeJsonForHtml = (data: unknown) =>
  JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

const DAY_NAMES = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export function buildJsonLd(data: SiteData, siteUrl: string): Record<string, unknown> {
  const s = data.settings;
  const sameAs = [s.contact?.instagram, s.contact?.tiktok].filter(Boolean);
  return {
    '@context': 'https://schema.org',
    '@type': 'LocalBusiness',
    name: s.studio?.name,
    description: s.seo?.description,
    url: siteUrl,
    image: s.hero?.image_url ? new URL(s.hero.image_url, siteUrl).toString() : undefined,
    telephone: s.contact?.phone ?? undefined,
    email: s.contact?.email ?? undefined,
    address: s.contact?.address ? { '@type': 'PostalAddress', streetAddress: s.contact.address } : undefined,
    openingHoursSpecification: data.opening_hours
      .filter((h) => !h.is_closed)
      .map((h) => ({ '@type': 'OpeningHoursSpecification', dayOfWeek: DAY_NAMES[h.day_of_week], opens: h.opening_time, closes: h.closing_time })),
    sameAs: sameAs.length ? sameAs : undefined,
    makesOffer: data.services.filter((sv) => sv.pricing_type !== 'quote').map((sv) => ({
      '@type': 'Offer',
      name: sv.name,
      price: sv.price,
      priceCurrency: s.currency,
    })),
  };
}

async function serveHome(request: Request, env: Env): Promise<Response> {
  const asset = await env.ASSETS!.fetch(request);
  if (!asset.ok || !(asset.headers.get('content-type') ?? '').includes('text/html')) return asset;
  let data: SiteData | null = null;
  let db: Db | null = null;
  try {
    db = dbFromEnv(env);
    data = await getSiteDataCached(db);
  } catch (err) {
    console.error('[home] contenu non injecté', err);
  } finally {
    db?.close().catch(() => undefined);
  }
  const headers = new Headers(asset.headers);
  applySecurityHeaders(headers);
  headers.set('cache-control', 'public, max-age=0, must-revalidate');
  if (!data) return new Response(asset.body, { status: asset.status, headers });

  const siteUrl = (env.PUBLIC_SITE_URL || data.settings.seo?.site_url || new URL(request.url).origin).replace(/\/$/, '');
  const seo = data.settings.seo;
  const ogImage = seo?.og_image ? new URL(seo.og_image, siteUrl).toString() : null;
  const heroImage = data.settings.hero?.image_url;
  const head = [
    heroImage ? `<link rel="preload" as="image" href="${escapeAttr(heroImage)}" fetchpriority="high">` : '',
    `<meta property="og:url" content="${escapeAttr(siteUrl)}/">`,
    ogImage ? `<meta property="og:image" content="${escapeAttr(ogImage)}">` : '',
    `<script type="application/ld+json">${escapeJsonForHtml(buildJsonLd(data, siteUrl))}</script>`,
    `<script type="application/json" id="site-data">${escapeJsonForHtml(data)}</script>`,
  ].join('');

  const rewriter = new HTMLRewriter()
    .on('title', { element: (el) => void el.setInnerContent(seo?.title ?? data!.settings.studio.name) })
    .on('meta[name="description"]', { element: (el) => void el.setAttribute('content', seo?.description ?? '') })
    .on('meta[property="og:title"]', { element: (el) => void el.setAttribute('content', seo?.title ?? '') })
    .on('meta[property="og:description"]', { element: (el) => void el.setAttribute('content', seo?.description ?? '') })
    .on('meta[name="theme-color"]', { element: (el) => void el.setAttribute('content', '#080808') })
    .on('link[rel="canonical"]', { element: (el) => void el.setAttribute('href', `${siteUrl}/`) })
    .on('head', { element: (el) => void el.append(head, { html: true }) });

  return rewriter.transform(new Response(asset.body, { status: asset.status, headers }));
}

function siteUrlFrom(env: Env, request: Request): string {
  return (env.PUBLIC_SITE_URL || new URL(request.url).origin).replace(/\/$/, '');
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) return handleApi(request, env, ctx);
    if (url.pathname === '/robots.txt') {
      const base = siteUrlFrom(env, request);
      return new Response(`User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\n\nSitemap: ${base}/sitemap.xml\n`, {
        headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' },
      });
    }
    if (url.pathname === '/sitemap.xml') {
      const base = siteUrlFrom(env, request);
      const today = new Date().toISOString().slice(0, 10);
      return new Response(
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${base}/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>1.0</priority></url>\n</urlset>\n`,
        { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' } },
      );
    }
    if (url.pathname === '/' || url.pathname === '/index.html') return serveHome(request, env);
    return env.ASSETS ? env.ASSETS.fetch(request) : new Response('Not found', { status: 404 });
  },

  async scheduled(event: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    const db = dbFromEnv(env);
    ctx.waitUntil(
      runScheduled(db, env, event.cron)
        .then((r) => console.log('[cron]', event.cron, JSON.stringify(r)))
        .catch((e) => console.error('[cron] échec', e))
        .finally(() => db.close()),
    );
  },
} satisfies ExportedHandler<Env>;
