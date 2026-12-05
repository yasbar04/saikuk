// Tâches planifiées (Cloudflare Cron Triggers, voir wrangler.jsonc).
//  - toutes les 5 min : expiration des demandes, sessions terminées,
//    envois bloqués, nouvelles tentatives WhatsApp
//  - chaque nuit       : politique de conservation des données
import type { Env } from './env';
import type { Db } from './lib/db';
import { dispatchNotifications, resetStuckNotifications } from './services/notifications';

export const NIGHTLY_CRON = '0 3 * * *';

export async function runScheduled(db: Db, env: Env, cron: string): Promise<Record<string, number>> {
  const result: Record<string, number> = {};
  const [expired] = await db.query<{ n: number }>('select studio_private.expire_pending_bookings() as n');
  const [completed] = await db.query<{ n: number }>('select studio_private.complete_past_bookings() as n');
  result.expired = Number(expired.n);
  result.completed = Number(completed.n);
  await resetStuckNotifications(db);
  result.notifications = await dispatchNotifications(db, env);
  if (cron === NIGHTLY_CRON) {
    const [anon] = await db.query<{ n: number }>('select studio_private.apply_retention_policy() as n');
    result.anonymized = Number(anon.n);
  }
  return result;
}
