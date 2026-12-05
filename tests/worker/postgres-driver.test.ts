// Vérifie l'API avec le VRAI pilote de production (postgres.js) connecté en
// TCP à une base PGlite (protocole PostgreSQL), et pas seulement via l'adaptateur PGlite.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { createPgDb, type Db } from '../../worker/lib/db';
import { ADMIN, api, bookingPayload, createTestDb, nextTuesday, testEnv } from '../helpers';

let server: PGLiteSocketServer;
let db: Db;
const port = 54400 + Math.floor(Math.random() * 500);

beforeAll(async () => {
  const { pg } = await createTestDb();
  server = new PGLiteSocketServer({ db: pg, port, host: '127.0.0.1' });
  await server.start();
  db = createPgDb(`postgres://postgres:postgres@127.0.0.1:${port}/postgres`);
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
});
afterAll(async () => {
  await db.close();
  await server.stop();
});

describe('pilote postgres.js (production)', () => {
  const day = nextTuesday();
  it('création de réservation avec options (paramètre JSON)', async () => {
    const [opt] = await db.query<{ id: string }>("select id from public.service_options where name = 'Tuning vocal'");
    const r = await api(db, testEnv(), 'POST', '/api/bookings', bookingPayload(day, '14:00', { option_ids: [opt.id] }));
    expect(r.status).toBe(201);
    expect(r.json.total_price).toBe(210);
    const [b] = await db.query<{ total_price: string; start_at: Date }>('select total_price, start_at from public.bookings');
    expect(Number(b.total_price)).toBe(210);
  });

  it('disponibilités, paramètres JSON et transitions', async () => {
    const avail = await api(db, testEnv(), 'GET', `/api/availability?service_id=00000000-0000-4000-a000-000000000001&date=${day}&duration=60`);
    expect(avail.status).toBe(200);
    expect(avail.json.slots.length).toBeGreaterThan(0);
    const put = await api(db, testEnv(), 'PUT', '/api/admin/settings/sections', { portfolio_enabled: true }, ADMIN);
    expect(put.status).toBe(200);
    const site = await api(db, testEnv(), 'GET', '/api/site');
    expect(site.json.settings.sections.portfolio_enabled).toBe(true);
    const list = await api(db, testEnv(), 'GET', '/api/admin/bookings', undefined, ADMIN);
    const id = list.json.items[0].id;
    const confirmed = await api(db, testEnv(), 'PATCH', `/api/admin/bookings/${id}`, { action: 'confirm' }, ADMIN);
    expect(confirmed.json.status).toBe('confirmed');
    const dash = await api(db, testEnv(), 'GET', '/api/admin/dashboard', undefined, ADMIN);
    expect(dash.json.confirmed_upcoming).toBe(1);
    const content = await api(db, testEnv(), 'POST', '/api/admin/content/services', { name: 'Test', pricing_type: 'fixed', price: 10, min_duration: 60, max_duration: 120, engineer_mode: 'none' }, ADMIN);
    expect(content.status).toBe(201);
  });

  it('ajout manuel puis détail (requêtes parallèles)', async () => {
    const created = await api(db, testEnv(), 'POST', '/api/admin/bookings', {
      service_id: '00000000-0000-4000-b000-000000000001', start_at: new Date(Date.now() + 50 * 86400000).toISOString().slice(0, 13) + ':00:00.000Z',
      duration_minutes: 60, customer_name: 'Manuel', phone: '+33611112222', status: 'pending',
    }, ADMIN);
    expect(created.status, created.text).toBe(201);
    const detail = await api(db, testEnv(), 'GET', `/api/admin/bookings/${created.json.id}`, undefined, ADMIN);
    expect(detail.status, detail.text).toBe(200);
    const dash = await api(db, testEnv(), 'GET', '/api/admin/dashboard', undefined, ADMIN);
    expect(dash.status, dash.text).toBe(200);
  });
});
