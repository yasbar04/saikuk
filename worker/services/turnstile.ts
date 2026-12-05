import { isDev, type Env } from '../env';
import { HttpError } from '../lib/http';

/**
 * Vérifie le jeton Cloudflare Turnstile côté serveur.
 * Obligatoire en production. En développement, sans clé, la vérification est
 * ignorée (les clés de test Cloudflare peuvent aussi être utilisées).
 */
export async function verifyTurnstile(env: Env, token: string | undefined, ip: string): Promise<void> {
  if (!env.TURNSTILE_SECRET_KEY) {
    if (isDev(env)) return;
    console.error('[turnstile] TURNSTILE_SECRET_KEY manquant en production');
    throw new HttpError(503, 'captcha_failed', 'Vérification anti-robot non configurée.');
  }
  if (!token) throw new HttpError(400, 'captcha_failed');
  const body = new FormData();
  body.append('secret', env.TURNSTILE_SECRET_KEY);
  body.append('response', token);
  if (ip && ip !== 'local') body.append('remoteip', ip);
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
  const data = (await res.json().catch(() => ({}))) as { success?: boolean };
  if (!data.success) throw new HttpError(400, 'captcha_failed');
}
