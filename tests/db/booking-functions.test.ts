// Tests de la logique PostgreSQL (vraies migrations exécutées dans PGlite).
import { beforeEach, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import type { Db } from '../../worker/lib/db';
import { SERVICE_VOCAL, at, createTestDb, nextTuesday } from '../helpers';

let pg: PGlite;
let db: Db;
const day = nextTuesday();

beforeEach(async () => {
  ({ pg, db } = await createTestDb());
});

async function create(start: string, duration = 120, phone = '+33612345678', source = 'website') {
  const rows = await db.query(
    `select * from studio_private.create_booking($1::uuid, $2::timestamptz, $3::integer, false, '[]'::jsonb, 90, 'EUR',
       'Client', null, $4, null, 1, null, false, $5)`,
    [SERVICE_VOCAL, start, duration, phone, source],
  );
  return rows[0] as Record<string, any>;
}

async function slots(duration = 120) {
  return db.query<{ slot_start: Date }>('select slot_start from studio_private.available_slots($1::date, $2)', [day, duration]);
}

const err = (p: Promise<unknown>) => p.then(() => 'ok', (e: Error) => e.message);

describe('création de réservation', () => {
  it('crée une demande en attente avec référence, expiration, historique et notification en file', async () => {
    const b = await create(at(day, '14:00'));
    expect(b.reference).toMatch(/^SAIKUK-\d{6}$/);
    expect(b.status).toBe('pending');
    expect(new Date(b.expires_at).getTime()).toBeGreaterThan(Date.now());
    // fin de créneau bloqué = fin + 15 min de préparation (seed)
    expect(new Date(b.blocked_until).getTime() - new Date(b.end_at).getTime()).toBe(15 * 60000);
    const hist = await db.query('select * from public.booking_status_history where booking_id = $1', [b.id]);
    expect(hist).toHaveLength(1);
    const notif = await db.query('select * from public.notification_logs where booking_id = $1', [b.id]);
    expect(notif[0]).toMatchObject({ notification_type: 'owner_new_booking', status: 'pending' });
  });

  it('refuse un créneau hors horaires d’ouverture ou non aligné', async () => {
    expect(await err(create(at(day, '08:00')))).toBe('outside_opening_hours');
    expect(await err(create(at(day, '21:00')))).toBe('outside_opening_hours'); // finirait après 22:00
    expect(await err(create(at(day, '14:10')))).toBe('outside_opening_hours'); // pas de 30 min
  });

  it('refuse une date passée', async () => {
    expect(await err(create(new Date(Date.now() - 86400000).toISOString()))).toBe('outside_opening_hours');
  });
});

describe('prévention des doubles réservations', () => {
  it('refuse un créneau identique', async () => {
    await create(at(day, '14:00'));
    expect(await err(create(at(day, '14:00'), 120, '+33700000001'))).toBe('slot_unavailable');
  });

  it('refuse les chevauchements partiels (avant, après, inclus, englobant)', async () => {
    await create(at(day, '14:00'), 120); // 14:00–16:00 (+15 min → 16:15)
    for (const [time, dur] of [
      ['13:00', 90], // finit 14:30
      ['15:30', 60], // commence pendant
      ['14:30', 60], // inclus
      ['13:00', 240], // englobe
      ['16:00', 60], // dans le temps de préparation
    ] as const) {
      expect(await err(create(at(day, time), dur, '+33700000002'))).toBe('slot_unavailable');
    }
  });

  it('respecte le temps de préparation dans les deux sens', async () => {
    await create(at(day, '14:00'), 120);
    // 16:30 est libre (16:15 = fin de préparation, aligné sur 30 min)
    expect((await create(at(day, '16:30'), 60, '+33700000003')).status).toBe('pending');
    // 12:00–13:30 + 15 min = 13:45 < 14:00 → OK ; 12:30–14:00 + 15 min chevauche → refusé
    expect((await create(at(day, '12:00'), 90, '+33700000004')).status).toBe('pending');
    expect(await err(create(at(day, '12:30'), 90, '+33700000005'))).toBe('slot_unavailable');
  });

  it('requêtes simultanées : une seule réussit', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 6 }, (_, i) => create(at(day, '18:00'), 120, `+3370000010${i}`)),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((r) => r.status === 'rejected').every((r) => (r as PromiseRejectedResult).reason.message === 'slot_unavailable')).toBe(true);
  });

  it('la contrainte d’exclusion bloque même une insertion SQL directe', async () => {
    const b = await create(at(day, '14:00'));
    const direct = db.query(
      `insert into public.bookings (reference, service_name, customer_name, phone, start_at, end_at, blocked_until,
         duration_minutes, total_price, status, source) values ('X-1', 'x', 'x', '+33612345670', $1, $2, $2, 60, 0, 'confirmed', 'admin')`,
      [at(day, '15:00'), at(day, '16:00')],
    );
    await expect(direct).rejects.toThrow(/bookings_no_overlap|conflicting key/);
    expect(b.status).toBe('pending');
  });

  it('les créneaux réservés disparaissent des disponibilités publiques', async () => {
    const before = (await slots()).length;
    await create(at(day, '14:00'));
    const after = await slots();
    expect(after.length).toBeLessThan(before);
    expect(after.some((s) => new Date(s.slot_start).toISOString() === at(day, '14:00'))).toBe(false);
  });
});

describe('blocages manuels', () => {
  it('un blocage rend le créneau indisponible et refuse la réservation', async () => {
    await db.query('select studio_private.create_blocked_slot($1, $2, $3, false, null)', [at(day, '10:00'), at(day, '13:00'), 'Maintenance']);
    expect(await err(create(at(day, '11:00')))).toBe('slot_blocked');
    expect(await err(create(at(day, '11:00'), 120, '+33612345678', 'admin'))).toBe('slot_blocked');
    expect((await slots()).some((s) => new Date(s.slot_start) < new Date(at(day, '13:00')))).toBe(false);
  });

  it('un blocage chevauchant une réservation active est refusé (sauf forçage)', async () => {
    await create(at(day, '14:00'));
    expect(await err(db.query('select studio_private.create_blocked_slot($1, $2, null, false, null)', [at(day, '15:00'), at(day, '17:00')]))).toBe(
      'conflicts_with_booking',
    );
    const forced = await db.query('select * from studio_private.create_blocked_slot($1, $2, null, false, null, true)', [at(day, '15:00'), at(day, '17:00')]);
    expect(forced).toHaveLength(1);
  });
});

describe('expiration des demandes', () => {
  it('une demande expirée libère le créneau et ne peut plus être confirmée sans revérification', async () => {
    const b = await create(at(day, '14:00'));
    await db.query("update public.bookings set expires_at = now() - interval '1 minute' where id = $1", [b.id]);

    // Le créneau est de nouveau proposé avant même le passage de la tâche planifiée.
    expect((await slots()).some((s) => new Date(s.slot_start).toISOString() === at(day, '14:00'))).toBe(true);

    const [{ n }] = await db.query<{ n: number }>('select studio_private.expire_pending_bookings() as n');
    expect(Number(n)).toBe(1);
    const status = (await db.query<{ status: string }>('select status from public.bookings where id = $1', [b.id]))[0].status;
    expect(status).toBe('expired');

    // Confirmation tardive (ex. bouton WhatsApp) refusée
    expect(await err(db.query("select studio_private.transition_booking($1, 'confirmed', 'whatsapp')", [b.id]))).toBe('booking_expired');

    // Un autre client prend le créneau → la revérification échoue
    await create(at(day, '14:00'), 120, '+33700000009');
    expect(await err(db.query("select studio_private.transition_booking($1, 'confirmed', 'admin', null, null, true)", [b.id]))).toBe(
      'slot_unavailable',
    );
  });

  it('confirmation admin d’une demande expirée si le créneau est toujours libre', async () => {
    const b = await create(at(day, '14:00'));
    await db.query("update public.bookings set expires_at = now() - interval '1 minute' where id = $1", [b.id]);
    await db.query('select studio_private.expire_pending_bookings()');
    const [r] = await db.query<{ status: string }>("select status from studio_private.transition_booking($1, 'confirmed', 'admin', null, null, true)", [b.id]);
    expect(r.status).toBe('confirmed');
  });
});

describe('transitions de statut', () => {
  it('applique la matrice de transitions', async () => {
    const b = await create(at(day, '14:00'));
    const t = (to: string) => db.query(`select status from studio_private.transition_booking($1, '${to}', 'admin')`, [b.id]);
    expect(await err(t('completed'))).toBe('invalid_transition');
    await t('confirmed');
    expect(await err(t('confirmed'))).toBe('already_in_status');
    expect(await err(t('rejected'))).toBe('invalid_transition');
    await t('cancelled');
    expect(await err(t('confirmed'))).toBe('invalid_transition');
    const hist = await db.query('select to_status from public.booking_status_history where booking_id = $1 order by id', [b.id]);
    expect(hist.map((h) => h.to_status)).toEqual(['pending', 'confirmed', 'cancelled']);
  });

  it('un refus libère le créneau', async () => {
    const b = await create(at(day, '14:00'));
    await db.query("select studio_private.transition_booking($1, 'rejected', 'whatsapp')", [b.id]);
    expect((await create(at(day, '14:00'), 120, '+33700000011')).status).toBe('pending');
  });

  it('notification client en file uniquement si consentement ET option activée', async () => {
    const b = await create(at(day, '14:00'));
    await db.query('update public.bookings set customer_whatsapp_consent = true where id = $1', [b.id]);
    await db.query("select studio_private.transition_booking($1, 'confirmed', 'admin')", [b.id]);
    let n = await db.query("select * from public.notification_logs where booking_id = $1 and notification_type = 'customer_confirmed'", [b.id]);
    expect(n).toHaveLength(0);

    await db.query(`update public.site_settings set value = '{"customer_enabled": true}' where key = 'notifications'`);
    const b2 = await create(at(day, '18:00'), 120, '+33700000012');
    await db.query('update public.bookings set customer_whatsapp_consent = true where id = $1', [b2.id]);
    await db.query("select studio_private.transition_booking($1, 'confirmed', 'admin')", [b2.id]);
    n = await db.query("select * from public.notification_logs where booking_id = $1 and notification_type = 'customer_confirmed'", [b2.id]);
    expect(n).toHaveLength(1);
  });

  it('les sessions confirmées passées passent en « Terminée »', async () => {
    const b = await create(at(day, '14:00'));
    await db.query("select studio_private.transition_booking($1, 'confirmed', 'admin')", [b.id]);
    await db.query(
      "update public.bookings set start_at = now() - interval '3 hours', end_at = now() - interval '1 hour', blocked_until = now() - interval '1 hour' where id = $1",
      [b.id],
    );
    await db.query('select studio_private.complete_past_bookings()');
    expect((await db.query('select status from public.bookings where id = $1', [b.id]))[0].status).toBe('completed');
  });
});

describe('modification de créneau', () => {
  it('déplace une réservation en vérifiant les conflits', async () => {
    const a = await create(at(day, '10:00'));
    await create(at(day, '14:00'), 120, '+33700000013');
    expect(await err(db.query('select studio_private.reschedule_booking($1, $2, 120, null, null)', [a.id, at(day, '13:00')]))).toBe('slot_unavailable');
    const [r] = await db.query('select * from studio_private.reschedule_booking($1, $2, 90, 67.5, null)', [a.id, at(day, '18:00')]);
    expect(new Date(r.start_at as string).toISOString()).toBe(at(day, '18:00'));
    expect(Number(r.total_price)).toBe(67.5);
  });
});

describe('anti-spam', () => {
  it('limite le nombre de demandes en attente par numéro', async () => {
    await create(at(day, '10:00'));
    await create(at(day, '13:00'));
    await create(at(day, '16:00'));
    expect(await err(create(at(day, '19:00')))).toBe('too_many_pending');
  });
});

describe('conservation des données', () => {
  it('anonymise les réservations anciennes terminées', async () => {
    const b = await create(at(day, '14:00'));
    await db.query("select studio_private.transition_booking($1, 'rejected', 'admin')", [b.id]);
    await db.query(
      "update public.bookings set start_at = now() - interval '30 months', end_at = now() - interval '30 months' + interval '2 hours', blocked_until = now() - interval '30 months' + interval '2 hours' where id = $1",
      [b.id],
    );
    await db.query('select studio_private.apply_retention_policy()');
    const [r] = await db.query('select customer_name, phone, anonymized_at from public.bookings where id = $1', [b.id]);
    expect(r.phone).toBeNull();
    expect(r.customer_name).toBe('Client anonymisé');
    expect(r.anonymized_at).not.toBeNull();
  });
});

describe('sécurité RLS (rôle public « anon »)', () => {
  it('les données privées sont inaccessibles, le contenu public lisible', async () => {
    await create(at(day, '14:00'));
    await pg.exec('set role anon');
    try {
      for (const table of ['bookings', 'booking_options', 'notification_logs', 'admin_users', 'blocked_slots', 'booking_status_history', 'webhook_events']) {
        await expect(pg.query(`select * from public.${table}`)).rejects.toThrow(/permission denied/);
      }
      await expect(pg.query('select * from studio_private.available_slots(current_date, 60)')).rejects.toThrow(/permission denied/);
      const services = await pg.query('select * from public.services');
      expect(services.rows.length).toBeGreaterThan(0);
      const settings = await pg.query<{ key: string }>('select key from public.site_settings');
      const keys = settings.rows.map((r) => r.key);
      expect(keys).toContain('studio');
      expect(keys).not.toContain('notifications');
      expect(keys).not.toContain('privacy');
      await expect(pg.query("insert into public.services (name, price) values ('x', 1)")).rejects.toThrow(/permission denied/);
    } finally {
      await pg.exec('reset role');
    }
  });

  it('les prestations désactivées sont masquées au public', async () => {
    await db.query(`update public.services set is_active = false where id = $1`, [SERVICE_VOCAL]);
    await pg.exec('set role anon');
    try {
      const r = await pg.query('select id from public.services where id = $1', [SERVICE_VOCAL]);
      expect(r.rows).toHaveLength(0);
    } finally {
      await pg.exec('reset role');
    }
  });
});
