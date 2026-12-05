// Tests d'intégration de l'API (Worker exécuté dans Node + vraie base PGlite).
// Aucun appel réseau réel : Meta, Turnstile et Supabase Auth sont simulés.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../../worker/lib/db';
import { computeSignature } from '../../worker/services/whatsapp';
import { ADMIN, SAIKUK, SERVICE_MIX, SERVICE_VOCAL, api, at, bookingPayload, createTestDb, nextTuesday, testEnv } from '../helpers';

let db: Db;
const day = nextTuesday();

beforeEach(async () => {
  ({ db } = await createTestDb());
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('API publique', () => {
  it('GET /api/site ne renvoie que des données publiques', async () => {
    await api(db, testEnv(), 'POST', '/api/bookings', bookingPayload(day));
    const r = await api(db, testEnv(), 'GET', '/api/site');
    expect(r.status).toBe(200);
    expect(r.json.services.length).toBe(8); // 6 prestations Saikuk + 2 fixtures de test
    expect(r.json.settings.studio.name).toBe('Saikuk');
    expect(r.json.settings.notifications).toBeUndefined();
    expect(r.json.settings.privacy).toBeUndefined();
    const text = JSON.stringify(r.json);
    expect(text).not.toContain('+33612345678');
    expect(text).not.toContain('client@example.com');
    expect(r.json.portfolio).toEqual([]); // section désactivée
  });

  it('GET /api/availability renvoie des créneaux sans données client', async () => {
    const r = await api(db, testEnv(), 'GET', `/api/availability?service_id=${SERVICE_VOCAL}&date=${day}&duration=120`);
    expect(r.status).toBe(200);
    expect(r.json.slots[0]).toEqual({ start: at(day, '10:00'), end: at(day, '12:00') });
    expect(Object.keys(r.json.slots[0])).toEqual(['start', 'end']);
  });

  it('GET /api/availability refuse une durée hors limites de la prestation', async () => {
    const r = await api(db, testEnv(), 'GET', `/api/availability?service_id=${SERVICE_VOCAL}&date=${day}&duration=30`);
    expect(r.status).toBe(400);
  });

  it('GET /api/availability/days résume les disponibilités par jour', async () => {
    const r = await api(db, testEnv(), 'GET', `/api/availability/days?service_id=${SERVICE_VOCAL}&from=${day}&to=${day}&duration=120`);
    expect(r.json.days).toEqual([{ date: day, slots: 21 }]);
  });
});

describe('POST /api/bookings', () => {
  it('crée la réservation, recalcule le prix côté serveur et notifie le propriétaire (simulation)', async () => {
    const r = await api(db, testEnv(), 'POST', '/api/bookings', { ...bookingPayload(day), total_price: 1 });
    expect(r.status).toBe(201);
    expect(r.json.reference).toMatch(/^SAIKUK-\d{6}$/);
    expect(r.json.status).toBe('pending');
    expect(r.json.total_price).toBe(180); // 3 h × 45 € + 3 h × 15 € (ingénieur), jamais le prix envoyé
    const [log] = await db.query('select * from public.notification_logs');
    expect(log).toMatchObject({ notification_type: 'owner_new_booking', status: 'simulated', attempts: 1 });
    expect(String(log.provider_message_id)).toMatch(/^sim-/);
    const [b] = await db.query('select phone, terms_accepted_at from public.bookings');
    expect(b.phone).toBe('+33612345678'); // normalisé E.164
    expect(b.terms_accepted_at).not.toBeNull();
  });

  it('forfait : prix fixe + options', async () => {
    const [opt] = await db.query("select id from public.service_options where service_id = $1", [SERVICE_MIX]);
    const r = await api(db, testEnv(), 'POST', '/api/bookings', bookingPayload(day, '10:00', { service_id: SERVICE_MIX, duration_minutes: 120, with_engineer: false, option_ids: [opt.id] }));
    expect(r.status).toBe(201);
    expect(r.json.total_price).toBe(170);
  });

  it('refuse une option d’une autre prestation', async () => {
    const [opt] = await db.query("select id from public.service_options where service_id = $1", [SERVICE_MIX]);
    const r = await api(db, testEnv(), 'POST', '/api/bookings', bookingPayload(day, '10:00', { option_ids: [opt.id] }));
    expect(r.status).toBe(400);
    expect(r.json.error).toBe('invalid_option');
  });

  it('valide les données (téléphone, conditions, champ piège)', async () => {
    expect((await api(db, testEnv(), 'POST', '/api/bookings', bookingPayload(day, '14:00', { phone: '0612' }))).status).toBe(400);
    expect((await api(db, testEnv(), 'POST', '/api/bookings', bookingPayload(day, '14:00', { terms_accepted: false }))).status).toBe(400);
    expect((await api(db, testEnv(), 'POST', '/api/bookings', bookingPayload(day, '14:00', { website: 'spam' }))).status).toBe(400);
    expect((await api(db, testEnv(), 'POST', '/api/bookings', bookingPayload(day, '14:00', { participants: 50 }))).json.error).toBe('too_many_participants');
    expect((await api(db, testEnv(), 'POST', '/api/bookings', '{bad json')).status).toBe(400);
  });

  it('renvoie 409 si le créneau vient d’être pris', async () => {
    expect((await api(db, testEnv(), 'POST', '/api/bookings', bookingPayload(day))).status).toBe(201);
    const r = await api(db, testEnv(), 'POST', '/api/bookings', bookingPayload(day, '15:00', { phone: '+33700000001' }));
    expect(r.status).toBe(409);
    expect(r.json.error).toBe('slot_unavailable');
  });

  it('requêtes simultanées sur le même créneau : une seule réservation', async () => {
    const results = await Promise.all(
      Array.from({ length: 5 }, (_, i) => api(db, testEnv(), 'POST', '/api/bookings', bookingPayload(day, '10:00', { phone: `+3370000020${i}` }))),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(4);
  });

  it('Turnstile : refuse un jeton invalide', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ success: false })));
    vi.stubGlobal('fetch', fetchMock);
    const env = testEnv({ TURNSTILE_SECRET_KEY: 'secret' });
    const r = await api(db, env, 'POST', '/api/bookings', bookingPayload(day, '14:00', { turnstile_token: 'bad' }));
    expect(r.status).toBe(400);
    expect(r.json.error).toBe('captcha_failed');
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(await db.query('select * from public.bookings')).toHaveLength(0);
  });

  it('Turnstile obligatoire en production', async () => {
    const r = await api(db, testEnv({ ENVIRONMENT: 'production' }), 'POST', '/api/bookings', bookingPayload(day));
    expect(r.status).toBe(503);
  });

  it('CORS : refuse une origine étrangère', async () => {
    const r = await api(db, testEnv(), 'POST', '/api/bookings', bookingPayload(day), { origin: 'https://evil.example' });
    expect(r.status).toBe(403);
  });
});

describe('notifications WhatsApp (API Meta simulée)', () => {
  const live = { WHATSAPP_ENABLED: 'true', WHATSAPP_ACCESS_TOKEN: 'token', WHATSAPP_PHONE_NUMBER_ID: '123456' };

  it('envoie le modèle au propriétaire avec boutons Accepter / Refuser', async () => {
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify({ messages: [{ id: 'wamid.OK' }] })));
    vi.stubGlobal('fetch', fetchMock);
    const r = await api(db, testEnv(live), 'POST', '/api/bookings', bookingPayload(day));
    expect(r.status).toBe(201);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://graph.facebook.com/v26.0/123456/messages');
    const body = JSON.parse(String(init.body));
    expect(body.to).toBe('33600000000');
    expect(body.template.name).toBe('studio_nouvelle_reservation');
    const bodyParams = body.template.components[0].parameters;
    expect(bodyParams.find((p: any) => p.parameter_name === 'total').text).toMatch(/180/);
    expect(bodyParams.find((p: any) => p.parameter_name === 'engineer').text).toBe('Oui');
    expect(body.template.components[1].parameters[0].payload).toMatch(/^BOOKING_ACCEPT:/);
    expect(body.template.components[2].parameters[0].payload).toMatch(/^BOOKING_REJECT:/);
    const [log] = await db.query('select status, provider_message_id from public.notification_logs');
    expect(log).toEqual({ status: 'sent', provider_message_id: 'wamid.OK' });
  });

  it('erreur temporaire : la réservation est conservée et une nouvelle tentative est planifiée', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: { message: 'Service unavailable', code: 131016 } }), { status: 503 })));
    const r = await api(db, testEnv(live), 'POST', '/api/bookings', bookingPayload(day));
    expect(r.status).toBe(201);
    expect(await db.query('select * from public.bookings')).toHaveLength(1);
    const [log] = await db.query('select status, error_code, next_retry_at, attempts from public.notification_logs');
    expect(log.status).toBe('failed');
    expect(log.error_code).toBe('131016');
    expect(log.next_retry_at).not.toBeNull();
  });

  it('erreur définitive : pas de nouvelle tentative automatique, renvoi manuel possible', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: { message: 'Invalid OAuth access token', code: 190 } }), { status: 401 })));
    await api(db, testEnv(live), 'POST', '/api/bookings', bookingPayload(day));
    const [log] = await db.query('select id, status, next_retry_at from public.notification_logs');
    expect(log.status).toBe('failed');
    expect(log.next_retry_at).toBeNull();

    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ messages: [{ id: 'wamid.RETRY' }] }))));
    const r = await api(db, testEnv(live), 'POST', '/api/admin/notifications/retry', { notification_id: log.id }, ADMIN);
    expect(r.status).toBe(200);
    expect(r.json.status).toBe('sent');
    expect(r.json.attempts).toBe(2);
  });

  it('la tâche planifiée relance les erreurs temporaires sans double envoi', async () => {
    const { runScheduled } = await import('../../worker/cron');
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 500 })));
    await api(db, testEnv(live), 'POST', '/api/bookings', bookingPayload(day));
    await db.query('update public.notification_logs set next_retry_at = now() - interval \'1 second\'');
    const ok = vi.fn(async () => new Response(JSON.stringify({ messages: [{ id: 'wamid.CRON' }] })));
    vi.stubGlobal('fetch', ok);
    await Promise.all([runScheduled(db, testEnv(live), '*/5 * * * *'), runScheduled(db, testEnv(live), '*/5 * * * *')]);
    expect(ok).toHaveBeenCalledTimes(1);
    const [log] = await db.query('select status from public.notification_logs');
    expect(log.status).toBe('sent');
  });
});

describe('administration : permissions', () => {
  it('401 sans jeton, 401 avec un mauvais jeton', async () => {
    expect((await api(db, testEnv(), 'GET', '/api/admin/bookings')).status).toBe(401);
    expect((await api(db, testEnv(), 'GET', '/api/admin/bookings', undefined, { authorization: 'Bearer nope' })).status).toBe(401);
  });

  it('le jeton de développement est refusé en production', async () => {
    const r = await api(db, testEnv({ ENVIRONMENT: 'production' }), 'GET', '/api/admin/bookings', undefined, ADMIN);
    expect(r.status).toBe(401);
  });

  it('utilisateur Supabase authentifié mais non administrateur : 403', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ id: '11111111-1111-4111-8111-111111111111', email: 'x@y.z' }))));
    const env = testEnv({ ENVIRONMENT: 'production', SUPABASE_URL: 'https://p.supabase.co', SUPABASE_ANON_KEY: 'anon' });
    const r = await api(db, env, 'GET', '/api/admin/bookings', undefined, { authorization: 'Bearer user-jwt' });
    expect(r.status).toBe(403);
  });

  it('administrateur enregistré : accès autorisé', async () => {
    const uid = '22222222-2222-4222-8222-222222222222';
    await db.query("insert into auth.users (id, email) values ($1, 'admin@studio.test')", [uid]);
    await db.query("insert into public.admin_users (user_id, email) values ($1, 'admin@studio.test')", [uid]);
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: uid, email: 'admin@studio.test' })));
    vi.stubGlobal('fetch', fetchMock);
    const env = testEnv({ ENVIRONMENT: 'production', SUPABASE_URL: 'https://p.supabase.co', SUPABASE_ANON_KEY: 'anon' });
    const r = await api(db, env, 'GET', '/api/admin/dashboard', undefined, { authorization: 'Bearer admin-jwt' });
    expect(r.status).toBe(200);
    expect(fetchMock.mock.calls[0][0]).toBe('https://p.supabase.co/auth/v1/user');
  });
});

describe('administration : réservations', () => {
  it('liste, recherche, filtre et détail', async () => {
    await api(db, testEnv(), 'POST', '/api/bookings', bookingPayload(day));
    const list = await api(db, testEnv(), 'GET', '/api/admin/bookings?q=Client%20Test&status=pending', undefined, ADMIN);
    expect(list.json.total).toBe(1);
    expect(list.json.items[0].owner_notification_status).toBe('simulated');
    const detail = await api(db, testEnv(), 'GET', `/api/admin/bookings/${list.json.items[0].id}`, undefined, ADMIN);
    expect(detail.json.history).toHaveLength(1);
    expect(detail.json.notifications).toHaveLength(1);
    expect((await api(db, testEnv(), 'GET', '/api/admin/bookings?status=confirmed', undefined, ADMIN)).json.total).toBe(0);
  });

  it('confirmer, noter, déplacer, annuler', async () => {
    const created = await api(db, testEnv(), 'POST', '/api/bookings', bookingPayload(day));
    const [{ id }] = await db.query('select id from public.bookings where reference = $1', [created.json.reference]);
    const patch = (body: unknown) => api(db, testEnv(), 'PATCH', `/api/admin/bookings/${id}`, body, ADMIN);
    expect((await patch({ action: 'confirm' })).json.status).toBe('confirmed');
    expect((await patch({ action: 'confirm' })).status).toBe(409);
    expect((await patch({ action: 'notes', admin_notes: 'Prévoir 2 micros' })).json.admin_notes).toBe('Prévoir 2 micros');
    const moved = await patch({ action: 'reschedule', start_at: at(day, '18:00'), duration_minutes: 120 });
    expect(moved.json.start_at).toBe(at(day, '18:00'));
    expect(moved.json.total_price).toBe(120); // 2 h × (45 + 15)
    expect((await patch({ action: 'cancel' })).json.status).toBe('cancelled');
  });

  it('ajout manuel d’une réservation confirmée, en dehors des horaires', async () => {
    const r = await api(db, testEnv(), 'POST', '/api/admin/bookings', {
      service_id: SERVICE_VOCAL,
      start_at: at(day, '08:00'),
      duration_minutes: 60,
      customer_name: 'Réservation téléphone',
      phone: '+33611111111',
      status: 'confirmed',
    }, ADMIN);
    expect(r.status).toBe(201);
    expect(r.json.status).toBe('confirmed');
    expect(r.json.source).toBe('admin');
    expect(await db.query("select * from public.notification_logs")).toHaveLength(0);
  });

  it('blocage de créneau et calendrier', async () => {
    const block = await api(db, testEnv(), 'POST', '/api/admin/blocked-slots', { start_at: at(day, '10:00'), end_at: at(day, '23:00'), reason: 'Fermé', all_day: true }, ADMIN);
    expect(block.status).toBe(201);
    const avail = await api(db, testEnv(), 'GET', `/api/availability?service_id=${SERVICE_VOCAL}&date=${day}&duration=60`);
    expect(avail.json.slots).toHaveLength(0);
    const cal = await api(db, testEnv(), 'GET', `/api/admin/calendar?from=${day}&to=${day}`, undefined, ADMIN);
    expect(cal.json.blocked).toHaveLength(1);
    expect((await api(db, testEnv(), 'DELETE', `/api/admin/blocked-slots/${block.json.id}`, undefined, ADMIN)).status).toBe(200);
  });

  it('contenu et paramètres : validation et mise à jour partielle', async () => {
    const created = await api(db, testEnv(), 'POST', '/api/admin/content/equipment', { category: 'Microphones', name: 'Micro', image_url: 'javascript:alert(1)' }, ADMIN);
    expect(created.status).toBe(400);
    const ok = await api(db, testEnv(), 'POST', '/api/admin/content/equipment', { category: 'Microphones', name: 'Micro', is_active: false }, ADMIN);
    expect(ok.status).toBe(201);
    const upd = await api(db, testEnv(), 'PATCH', `/api/admin/content/equipment/${ok.json.id}`, { name: 'Micro 2' }, ADMIN);
    expect(upd.json).toMatchObject({ name: 'Micro 2', is_active: false });
    expect((await api(db, testEnv(), 'GET', '/api/admin/content/bookings', undefined, ADMIN)).status).toBe(404);
    const s = await api(db, testEnv(), 'PUT', '/api/admin/settings/currency', '"CHF"', ADMIN);
    expect(s.status).toBe(200);
    expect((await api(db, testEnv(), 'PUT', '/api/admin/settings/currency', '"francs"', ADMIN)).status).toBe(400);
  });
});

describe('webhook WhatsApp', () => {
  const env = testEnv();
  async function signedPost(payload: unknown, secret = 'app-secret') {
    const raw = JSON.stringify(payload);
    const sig = await computeSignature(secret, raw);
    return api(db, env, 'POST', '/api/webhooks/whatsapp', raw, { 'x-hub-signature-256': `sha256=${sig}` });
  }
  const buttonEvent = (id: string, payload: string, from = '33600000000') => ({
    object: 'whatsapp_business_account',
    entry: [{ changes: [{ field: 'messages', value: { contacts: [{ wa_id: from }], messages: [{ id, from, type: 'button', button: { payload, text: 'Accepter' } }] } }] }],
  });

  async function newBooking(time = '14:00') {
    const r = await api(db, env, 'POST', '/api/bookings', bookingPayload(day, time, { phone: `+3361234${time.replace(':', '')}` }));
    return (await db.query('select id from public.bookings where reference = $1', [r.json.reference]))[0].id as string;
  }
  const statusOf = async (id: string) => (await db.query('select status from public.bookings where id = $1', [id]))[0].status;

  it('GET : vérification de l’abonnement Meta', async () => {
    const ok = await api(db, env, 'GET', '/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=4242');
    expect(ok.status).toBe(200);
    expect(ok.text).toBe('4242');
    expect((await api(db, env, 'GET', '/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=bad&hub.challenge=1')).status).toBe(403);
  });

  it('POST : refuse une signature absente ou invalide', async () => {
    const id = await newBooking();
    expect((await api(db, env, 'POST', '/api/webhooks/whatsapp', JSON.stringify(buttonEvent('w1', `BOOKING_ACCEPT:${id}`)))).status).toBe(401);
    expect((await signedPost(buttonEvent('w1', `BOOKING_ACCEPT:${id}`), 'wrong-secret')).status).toBe(401);
    expect(await statusOf(id)).toBe('pending');
  });

  it('bouton Accepter : confirme la réservation et accuse réception', async () => {
    const id = await newBooking();
    const r = await signedPost(buttonEvent('wamid.A1', `BOOKING_ACCEPT:${id}`));
    expect(r.status).toBe(200);
    expect(await statusOf(id)).toBe('confirmed');
    const hist = await db.query("select actor from public.booking_status_history where booking_id = $1 and to_status = 'confirmed'", [id]);
    expect(hist[0].actor).toBe('whatsapp');
    expect(await db.query("select * from public.notification_logs where notification_type = 'owner_ack'")).toHaveLength(1);
  });

  it('événement dupliqué : traité une seule fois', async () => {
    const id = await newBooking();
    await signedPost(buttonEvent('wamid.DUP', `BOOKING_ACCEPT:${id}`));
    await signedPost(buttonEvent('wamid.DUP', `BOOKING_ACCEPT:${id}`));
    expect(await db.query("select * from public.notification_logs where notification_type = 'owner_ack'")).toHaveLength(1);
    expect(await db.query("select * from public.booking_status_history where booking_id = $1 and to_status = 'confirmed'", [id])).toHaveLength(1);
  });

  it('bouton Refuser : refuse et libère le créneau', async () => {
    const id = await newBooking();
    await signedPost(buttonEvent('wamid.R1', `BOOKING_REJECT:${id}`));
    expect(await statusOf(id)).toBe('rejected');
    const avail = await api(db, env, 'GET', `/api/availability?service_id=${SERVICE_VOCAL}&date=${day}&duration=180`);
    expect(avail.json.slots.some((s: any) => s.start === at(day, '14:00'))).toBe(true);
  });

  it('ignore les messages d’un autre numéro que celui du propriétaire', async () => {
    const id = await newBooking();
    await signedPost(buttonEvent('wamid.X', `BOOKING_ACCEPT:${id}`, '33799999999'));
    expect(await statusOf(id)).toBe('pending');
  });

  it('demande expirée : pas de confirmation tardive', async () => {
    const id = await newBooking();
    await db.query("update public.bookings set expires_at = now() - interval '1 minute' where id = $1", [id]);
    await signedPost(buttonEvent('wamid.E', `BOOKING_ACCEPT:${id}`));
    expect(await statusOf(id)).toBe('expired');
    const [ack] = await db.query("select * from public.notification_logs where notification_type = 'owner_ack'");
    expect(ack).toBeDefined();
  });

  it('réponse texte « ACCEPTER <référence> » acceptée en secours', async () => {
    const id = await newBooking();
    const [{ reference }] = await db.query('select reference from public.bookings where id = $1', [id]);
    await signedPost({
      object: 'whatsapp_business_account',
      entry: [{ changes: [{ field: 'messages', value: { messages: [{ id: 'wamid.T', from: '33600000000', type: 'text', text: { body: `accepter ${reference}` } }] } }] }],
    });
    expect(await statusOf(id)).toBe('confirmed');
  });

  it('statuts de remise : progression et échec', async () => {
    await db.query("insert into public.notification_logs (notification_type, recipient, status, provider_message_id) values ('owner_ack', 'x', 'sent', 'wamid.S')");
    const statusEvent = (status: string, errors?: unknown) => ({
      object: 'whatsapp_business_account',
      entry: [{ changes: [{ field: 'messages', value: { statuses: [{ id: 'wamid.S', status, errors }] } }] }],
    });
    await signedPost(statusEvent('read'));
    await signedPost(statusEvent('delivered')); // arrive en retard : ne doit pas régresser
    expect((await db.query("select status from public.notification_logs where provider_message_id = 'wamid.S'"))[0].status).toBe('read');
    await signedPost(statusEvent('failed', [{ code: 131026, title: 'Message undeliverable' }]));
    const [log] = await db.query("select status, error_code from public.notification_logs where provider_message_id = 'wamid.S'");
    expect(log).toEqual({ status: 'failed', error_code: '131026' });
  });
});

describe('maîtrise des coûts WhatsApp', () => {
  it('pas d’accusé de réception réel au propriétaire si WHATSAPP_OWNER_ACK_ENABLED≠true', async () => {
    const live = testEnv({ WHATSAPP_ENABLED: 'true', WHATSAPP_ACCESS_TOKEN: 't', WHATSAPP_PHONE_NUMBER_ID: '1' });
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ messages: [{ id: 'wamid.X' }] })));
    vi.stubGlobal('fetch', fetchMock);
    const r = await api(db, live, 'POST', '/api/bookings', bookingPayload(day));
    const [{ id }] = await db.query('select id from public.bookings where reference = $1', [r.json.reference]);
    expect(fetchMock).toHaveBeenCalledTimes(1); // notification au propriétaire
    const raw = JSON.stringify({
      object: 'whatsapp_business_account',
      entry: [{ changes: [{ field: 'messages', value: { messages: [{ id: 'wamid.ACK', from: '33600000000', type: 'button', button: { payload: `BOOKING_ACCEPT:${id}` } }] } }] }],
    });
    const sig = await computeSignature('app-secret', raw);
    await api(db, live, 'POST', '/api/webhooks/whatsapp', raw, { 'x-hub-signature-256': `sha256=${sig}` });
    expect((await db.query('select status from public.bookings where id = $1', [id]))[0].status).toBe('confirmed');
    expect(fetchMock).toHaveBeenCalledTimes(1); // aucun message supplémentaire facturé
  });
});

describe('export iCalendar', () => {
  it('téléchargement réservé à l’administrateur', async () => {
    expect((await api(db, testEnv(), 'GET', '/api/admin/calendar.ics')).status).toBe(401);
    await api(db, testEnv(), 'POST', '/api/bookings', bookingPayload(day));
    const r = await api(db, testEnv(), 'GET', '/api/admin/calendar.ics', undefined, ADMIN);
    expect(r.status).toBe(200);
    expect(r.text).toContain('BEGIN:VCALENDAR');
    expect(r.text).toContain('STATUS:TENTATIVE');
    expect(r.text).toContain(`DTSTART:${at(day, '14:00').replace(/[-:]/g, '').replace('.000', '')}`);
    expect((await api(db, testEnv(), 'GET', '/api/admin/calendar.ics?from=demain', undefined, ADMIN)).status).toBe(400);
  });

  it('abonnement par lien secret : création, accès, régénération, désactivation', async () => {
    await api(db, testEnv(), 'POST', '/api/bookings', bookingPayload(day));
    expect((await api(db, testEnv(), 'GET', '/api/admin/calendar-feed', undefined, ADMIN)).json.url).toBeNull();

    const created = await api(db, testEnv(), 'POST', '/api/admin/calendar-feed', undefined, ADMIN);
    const url = new URL(created.json.url);
    expect(url.pathname).toMatch(/^\/api\/calendar\/[0-9a-f]{64}\.ics$/);

    const feed = await api(db, testEnv(), 'GET', url.pathname);
    expect(feed.status).toBe(200);
    expect(feed.text).toContain('Client Test');

    // Mauvais jeton, jeton malformé
    expect((await api(db, testEnv(), 'GET', `/api/calendar/${'0'.repeat(64)}.ics`)).status).toBe(404);
    expect((await api(db, testEnv(), 'GET', '/api/calendar/nimporte-quoi')).status).toBe(404);

    // Le jeton n'est jamais exposé publiquement
    expect(JSON.stringify((await api(db, testEnv(), 'GET', '/api/site')).json)).not.toContain(url.pathname.slice(14, 78));

    // Régénération : l'ancien lien cesse de fonctionner
    const regenerated = await api(db, testEnv(), 'POST', '/api/admin/calendar-feed', undefined, ADMIN);
    expect((await api(db, testEnv(), 'GET', url.pathname)).status).toBe(404);
    expect((await api(db, testEnv(), 'GET', new URL(regenerated.json.url).pathname)).status).toBe(200);

    // Désactivation
    await api(db, testEnv(), 'DELETE', '/api/admin/calendar-feed', undefined, ADMIN);
    expect((await api(db, testEnv(), 'GET', new URL(regenerated.json.url).pathname)).status).toBe(404);
  });
});

describe('tarifs Saikuk côté serveur', () => {
  it('recalcule le total du studio avec ingénieur (800 DH/h tout compris)', async () => {
    const r = await api(db, testEnv(), 'POST', '/api/bookings', bookingPayload(day, '14:00', { service_id: SAIKUK.studio, duration_minutes: 120, with_engineer: true }));
    expect(r.status).toBe(201);
    expect(r.json.total_price).toBe(1600);
    expect(r.json.currency).toBe('MAD');
  });

  it('tarif dégressif sans ingénieur : 3 h = 1 350 DH', async () => {
    const r = await api(db, testEnv(), 'POST', '/api/bookings', bookingPayload(day, '10:00', { service_id: SAIKUK.studio, duration_minutes: 180, with_engineer: false }));
    expect(r.json.total_price).toBe(1350);
  });

  it('salle DJ et grand setup : 2 h = 400 DH et 1 000 DH', async () => {
    const dj = await api(db, testEnv(), 'POST', '/api/bookings', bookingPayload(day, '10:00', { service_id: SAIKUK.djRoom, duration_minutes: 120, with_engineer: false, phone: '+212600000001' }));
    expect(dj.json.total_price).toBe(400);
    const big = await api(db, testEnv(), 'POST', '/api/bookings', bookingPayload(day, '16:00', { service_id: SAIKUK.bigSetup, duration_minutes: 120, with_engineer: false, phone: '+212600000002' }));
    expect(big.json.total_price).toBe(1000);
  });

  it('plateau podcast sur devis : réservable, total « sur devis »', async () => {
    const r = await api(db, testEnv(), 'POST', '/api/bookings', bookingPayload(day, '18:00', { service_id: SAIKUK.podcast, duration_minutes: 120, with_engineer: false }));
    expect(r.status).toBe(201);
    expect(r.json.total_price).toBeNull();
    const [b] = await db.query('select quote_required from public.bookings where reference = $1', [r.json.reference]);
    expect(b.quote_required).toBe(true);
  });

  it('mixage/mastering et Saikuk Record : pas de créneau, demande via WhatsApp', async () => {
    for (const id of [SAIKUK.mixMaster, SAIKUK.record]) {
      const r = await api(db, testEnv(), 'POST', '/api/bookings', bookingPayload(day, '12:00', { service_id: id, duration_minutes: 60, with_engineer: false }));
      expect(r.status).toBe(409);
      expect((await api(db, testEnv(), 'GET', `/api/availability?service_id=${id}&date=${day}&duration=60`)).status).toBe(404);
    }
  });
});
