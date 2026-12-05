// Base PostgreSQL locale (PGlite, WebAssembly) avec les vraies migrations.
// Utilisée par les tests automatisés et par `npm run dev` (sans Docker).
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

export async function createLocalDb({ seed = true, dataDir } = {}) {
  const pg = new PGlite(dataDir);
  await pg.waitReady;
  const already = await pg.query("select to_regclass('public.bookings') as t");
  if (already.rows[0].t) return pg;
  await pg.exec(readFileSync(join(root, 'scripts/lib/supabase-shim.sql'), 'utf8'));
  const dir = join(root, 'supabase/migrations');
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    if (file.includes('storage')) continue; // schéma storage propre à Supabase
    await pg.exec(readFileSync(join(dir, file), 'utf8'));
  }
  if (seed) await pg.exec(readFileSync(join(root, 'supabase/seed.sql'), 'utf8'));
  return pg;
}
