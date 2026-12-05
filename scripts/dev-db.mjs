// Base PostgreSQL locale pour le développement, SANS Docker :
// PGlite (Postgres compilé en WebAssembly) exposé sur 127.0.0.1:54329.
// Les vraies migrations Supabase et le seed sont appliqués au démarrage.
// Les données sont conservées dans .local/pgdata (supprimez ce dossier pour repartir de zéro).
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { mkdirSync } from 'node:fs';
import { createLocalDb } from './lib/local-db.mjs';

const port = Number(process.env.DEV_DB_PORT ?? 54329);
const persist = !process.argv.includes('--memory');
if (persist) mkdirSync('.local', { recursive: true });

const db = await createLocalDb({ seed: true, dataDir: persist ? './.local/pgdata' : undefined });
const server = new PGLiteSocketServer({ db, port, host: '127.0.0.1', maxConnections: 10 });
await server.start();
console.log(`[dev-db] PostgreSQL local (PGlite) prêt sur postgres://postgres@127.0.0.1:${port}/postgres${persist ? ' — données : .local/pgdata' : ' — en mémoire'}`);

const stop = async () => {
  await server.stop().catch(() => undefined);
  await db.close().catch(() => undefined);
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
