// Outils de test : base PostgreSQL réelle (PGlite) avec les migrations du projet.
import type { PGlite } from '@electric-sql/pglite';
// @ts-expect-error module JS sans types
import { createLocalDb } from '../scripts/lib/local-db.mjs';
import type { Db } from '../worker/lib/db';
import type { Env } from '../worker/env';
import { handleApi } from '../worker/index';
import { addDays, isoWeekday, todayInTz, zonedToUtc } from '../shared/time';

export const TZ = 'Europe/Paris';
export const SERVICE_VOCAL = '00000000-0000-4000-a000-000000000001'; // 45 €/h, ingénieur optionnel 15 €/h
export const SERVICE_MIX = '00000000-0000-4000-a000-000000000002'; // forfait 150 €

// Prestations fictives propres aux tests (indépendantes des tarifs réels du seed).
const FIXTURES = `
insert into public.services (id, name, description, pricing_type, price, min_duration, max_duration, engineer_mode, engineer_hourly_price, display_order) values
('${'00000000-0000-4000-a000-000000000001'}', 'Enregistrement vocal', 'Fixture de test', 'hourly', 45, 60, 480, 'optional', 15, 100),
('${'00000000-0000-4000-a000-000000000002'}', 'Mixage', 'Fixture de test', 'fixed', 150, 120, 480, 'included', 0, 101);
insert into public.service_options (service_id, name, description, price, pricing_type, display_order) values
('00000000-0000-4000-a000-000000000001', 'Tuning vocal', '', 30, 'fixed', 1),
('00000000-0000-4000-a000-000000000001', 'Export des pistes séparées', '', 10, 'fixed', 2),
('00000000-0000-4000-a000-000000000002', 'Version instrumentale', '', 20, 'fixed', 1);
`;

export const SAIKUK = {
  studio: '00000000-0000-4000-b000-000000000001',
  djRoom: '00000000-0000-4000-b000-000000000002',
  bigSetup: '00000000-0000-4000-b000-000000000003',
  podcast: '00000000-0000-4000-b000-000000000004',
  mixMaster: '00000000-0000-4000-b000-000000000005',
  record: '00000000-0000-4000-b000-000000000006',
};

export async function createTestDb(): Promise<{ pg: PGlite; db: Db }> {
  const pg: PGlite = await createLocalDb({ seed: true });
  await pg.exec(FIXTURES);
  const db: Db = {
    query: async <T>(text: string, params: unknown[] = []) => (await pg.query(text, params as unknown[])).rows as T[],
    close: async () => undefined,
  };
  return { pg, db };
}

/** Prochaine date (≥ 3 jours) tombant un mardi — jour ouvert 10:00–22:00 dans le seed. */
export function nextTuesday(minDays = 3): string {
  let d = addDays(todayInTz(TZ), minDays);
  while (isoWeekday(d) !== 2) d = addDays(d, 1);
  return d;
}

export const at = (date: string, time: string) => zonedToUtc(date, time, TZ);

export function testEnv(overrides: Partial<Env> = {}): Env {
  return {
    ENVIRONMENT: 'development',
    PUBLIC_SITE_URL: 'http://localhost:5173',
    DEV_ADMIN_TOKEN: 'dev-token',
    WHATSAPP_ENABLED: 'false',
    WHATSAPP_ADMIN_PHONE_NUMBER: '+33600000000',
    WHATSAPP_VERIFY_TOKEN: 'verify-me',
    META_APP_SECRET: 'app-secret',
    WHATSAPP_BOOKING_TEMPLATE_NAME: 'studio_nouvelle_reservation',
    WHATSAPP_TEMPLATE_LANGUAGE: 'fr',
    ...overrides,
  };
}

export async function api(
  db: Db,
  env: Env,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<{ status: number; json: any; text: string }> {
  const init: RequestInit = { method, headers: { ...headers } };
  if (body !== undefined) {
    init.body = typeof body === 'string' ? body : JSON.stringify(body);
    (init.headers as Record<string, string>)['content-type'] ??= 'application/json';
  }
  const res = await handleApi(new Request(`http://localhost${path}`, init), env, { waitUntil: () => undefined }, { db });
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* réponse texte */
  }
  return { status: res.status, json, text };
}

export const ADMIN = { authorization: 'Bearer dev-token' };

export function bookingPayload(date: string, time = '14:00', overrides: Record<string, unknown> = {}) {
  return {
    service_id: SERVICE_VOCAL,
    start_at: at(date, time),
    duration_minutes: 180,
    with_engineer: true,
    option_ids: [],
    customer_name: 'Client Test',
    artist_name: 'Nom de scène',
    phone: '+33 6 12 34 56 78',
    email: 'client@example.com',
    participants: 2,
    project_description: "Enregistrement d'un single.",
    terms_accepted: true,
    whatsapp_consent: true,
    ...overrides,
  };
}
