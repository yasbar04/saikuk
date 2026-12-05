// Accès PostgreSQL minimal. Toutes les requêtes utilisent des paramètres
// positionnels ($1, $2…) : aucune concaténation de données utilisateur.
import postgres from 'postgres';
import type { Env } from '../env';

export type Row = Record<string, unknown>;

export interface Db {
  query<T = Row>(text: string, params?: unknown[]): Promise<T[]>;
  close(): Promise<void>;
}

// La base locale de développement (PGlite via pglite-socket) ne supporte pas
// l'entrelacement de requêtes venant de connexions simultanées : en local
// uniquement, les requêtes SQL sont exécutées une par une.
// Verrou par simple drapeau + attente par minuterie : workerd interdit d'attendre
// une promesse créée par une autre requête HTTP (cela bloquerait le Worker).
let localBusySince = 0;
const LOCAL_LOCK_STALE_MS = 10_000;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function withLocalLock<T>(fn: () => Promise<T>): Promise<T> {
  while (localBusySince && Date.now() - localBusySince < LOCAL_LOCK_STALE_MS) await sleep(3);
  localBusySince = Date.now();
  try {
    return await fn();
  } finally {
    localBusySince = 0;
  }
}

export function createPgDb(connectionString: string): Db {
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(connectionString);
  const sql = postgres(connectionString, {
    prepare: false, // requis par le pooler Supabase en mode transaction
    max: 1,
    fetch_types: false,
    idle_timeout: 5,
    connect_timeout: 10,
    ssl: local ? false : 'require',
  });
  const run = async <T>(text: string, params: unknown[] = []) => (await sql.unsafe(text, params as never[])) as unknown as T[];
  return {
    query: local ? <T>(text: string, params: unknown[] = []) => withLocalLock(() => run<T>(text, params)) : run,
    close: () => sql.end({ timeout: 2 }),
  };
}

export function dbFromEnv(env: Env): Db {
  const url = env.HYPERDRIVE?.connectionString ?? env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL (ou binding HYPERDRIVE) non configuré');
  return createPgDb(url);
}

// Normalisation des types renvoyés par les pilotes (numeric -> string, etc.)
export const num = (v: unknown): number => (v === null || v === undefined ? 0 : Number(v));
export const iso = (v: unknown): string => (v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString());
export const isoOrNull = (v: unknown): string | null => (v === null || v === undefined ? null : iso(v));

/** Erreurs métier levées par les fonctions SQL (raise exception '<code>'). */
export const BUSINESS_ERRORS = new Set([
  'slot_unavailable',
  'slot_blocked',
  'outside_opening_hours',
  'too_many_pending',
  'service_unavailable',
  'booking_not_found',
  'already_in_status',
  'invalid_transition',
  'booking_expired',
  'conflicts_with_booking',
  'invalid_range',
  'invalid_status',
]);

export function businessErrorCode(err: unknown): string | null {
  const message = (err as { message?: string })?.message ?? '';
  return BUSINESS_ERRORS.has(message) ? message : null;
}
