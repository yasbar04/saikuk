import { isDev, type Env } from '../env';
import { HttpError, clientIp, safeEqual } from '../lib/http';
import type { AdminUser, Ctx } from '../lib/context';

// -----------------------------------------------------------------------------
// CORS restrictif : le site et l'API partagent la même origine en production.
// Seules les origines listées dans ALLOWED_ORIGINS sont acceptées en plus.
// -----------------------------------------------------------------------------
export function allowedOrigins(env: Env, url: URL): Set<string> {
  const list = (env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return new Set([url.origin, ...list]);
}

export function corsHeaders(request: Request, env: Env, url: URL): Headers {
  const headers = new Headers();
  const origin = request.headers.get('origin');
  if (origin && allowedOrigins(env, url).has(origin)) {
    headers.set('access-control-allow-origin', origin);
    headers.set('access-control-allow-credentials', 'false');
    headers.set('access-control-allow-methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
    headers.set('access-control-allow-headers', 'authorization, content-type');
    headers.set('access-control-max-age', '600');
    headers.set('vary', 'origin');
  }
  return headers;
}

/** Refuse les requêtes d'écriture envoyées depuis une origine étrangère. */
export function assertOrigin(request: Request, env: Env, url: URL): void {
  if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return;
  const origin = request.headers.get('origin');
  if (origin && !allowedOrigins(env, url).has(origin)) {
    throw new HttpError(403, 'forbidden', 'Origine non autorisée');
  }
}

// -----------------------------------------------------------------------------
// Limitation du nombre de requêtes (binding Cloudflare Rate Limiting).
// -----------------------------------------------------------------------------
export async function rateLimit(ctx: Ctx, limiter: 'BOOKING_LIMITER' | 'API_LIMITER'): Promise<void> {
  const binding = ctx.env[limiter];
  if (!binding) return; // absent en tests / si non configuré
  const { success } = await binding.limit({ key: `${limiter}:${clientIp(ctx.request)}` });
  if (!success) throw new HttpError(429, 'rate_limited');
}

// -----------------------------------------------------------------------------
// Authentification administrateur : jeton Supabase Auth vérifié côté serveur,
// puis contrôle de la liste blanche public.admin_users.
// -----------------------------------------------------------------------------
export async function requireAdmin(ctx: Ctx): Promise<AdminUser> {
  const auth = ctx.request.headers.get('authorization') ?? '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token) throw new HttpError(401, 'unauthorized');

  // Mode développement local sans Supabase Auth (jamais actif en production).
  const host = ctx.url.hostname;
  if (
    isDev(ctx.env) &&
    ctx.env.DEV_ADMIN_TOKEN &&
    (host === 'localhost' || host === '127.0.0.1') &&
    safeEqual(token, ctx.env.DEV_ADMIN_TOKEN)
  ) {
    return { id: null, email: 'admin@localhost' };
  }

  const { SUPABASE_URL, SUPABASE_ANON_KEY } = ctx.env;
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) throw new HttpError(401, 'unauthorized');

  const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SUPABASE_ANON_KEY, authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new HttpError(401, 'unauthorized');
  const user = (await res.json()) as { id?: string; email?: string };
  if (!user.id) throw new HttpError(401, 'unauthorized');

  const rows = await ctx.db.query('select 1 from public.admin_users where user_id = $1', [user.id]);
  if (rows.length === 0) throw new HttpError(403, 'forbidden');
  return { id: user.id, email: user.email ?? '' };
}

// -----------------------------------------------------------------------------
// En-têtes de sécurité appliqués aux pages HTML servies par le Worker.
// (Les fichiers statiques reçoivent les mêmes via public/_headers.)
// -----------------------------------------------------------------------------
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' https://challenges.cloudflare.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https://*.supabase.co",
  'frame-src https://challenges.cloudflare.com https://open.spotify.com https://w.soundcloud.com https://www.youtube-nocookie.com',
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join('; ');

export function applySecurityHeaders(headers: Headers): void {
  headers.set('content-security-policy', CONTENT_SECURITY_POLICY);
  headers.set('x-content-type-options', 'nosniff');
  headers.set('referrer-policy', 'strict-origin-when-cross-origin');
  headers.set('permissions-policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  headers.set('x-frame-options', 'DENY');
  headers.set('strict-transport-security', 'max-age=31536000; includeSubDomains');
}
