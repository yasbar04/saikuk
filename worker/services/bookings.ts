// Création de réservation : prix recalculé côté serveur à partir des tarifs en
// base, puis insertion atomique via studio_private.create_booking.
import { computePrice } from '../../shared/pricing';
import type { AdminBooking, SiteSettings } from '../../shared/types';
import type { Db } from '../lib/db';
import { HttpError } from '../lib/http';
import { loadSettings, mapBooking, mapOption, mapService } from './site';

export interface NewBooking {
  service_id: string;
  start_at: string;
  duration_minutes: number;
  with_engineer: boolean;
  option_ids: string[];
  customer_name: string;
  artist_name: string | null;
  phone: string;
  email: string | null;
  participants: number;
  project_description: string | null;
  whatsapp_consent: boolean;
  admin_notes?: string | null;
  status?: 'pending' | 'confirmed';
  total_override?: number | null;
}

export async function quote(db: Db, serviceId: string, durationMinutes: number, withEngineer: boolean, optionIds: string[], onlyActive: boolean) {
  const svcRows = await db.query('select * from public.services where id = $1', [serviceId]);
  if (!svcRows[0] || (onlyActive && !svcRows[0].is_active)) throw new HttpError(409, 'service_unavailable');
  const service = mapService(svcRows[0]);

  const uniqueIds = [...new Set(optionIds)];
  const optRows = uniqueIds.length
    ? await db.query(
        `select * from public.service_options
          where service_id = $1 and id = any (select jsonb_array_elements_text($2::text::jsonb)::uuid)
            ${onlyActive ? 'and is_active' : ''}`,
        [serviceId, JSON.stringify(uniqueIds)],
      )
    : [];
  if (optRows.length !== uniqueIds.length) throw new HttpError(400, 'invalid_option');
  const options = optRows.map(mapOption);
  const price = computePrice({ service, options, durationMinutes, withEngineer });
  return { service, options, price };
}

export async function createBooking(
  db: Db,
  input: NewBooking,
  source: 'website' | 'admin',
  actorId: string | null = null,
): Promise<AdminBooking> {
  const settings = (await loadSettings(db)) as SiteSettings;
  const maxParticipants = settings.booking?.max_participants ?? 8;
  const maxDuration = settings.booking?.max_duration_minutes ?? 720;
  if (source === 'website' && input.participants > maxParticipants) throw new HttpError(400, 'too_many_participants');

  const { service, price } = await quote(
    db,
    input.service_id,
    input.duration_minutes,
    input.with_engineer,
    input.option_ids,
    source === 'website',
  );

  if (source === 'website') {
    if (service.booking_mode !== 'slot') throw new HttpError(409, 'service_unavailable');
    if (input.duration_minutes < service.min_duration || input.duration_minutes > Math.min(service.max_duration, maxDuration)) {
      throw new HttpError(400, 'invalid_duration');
    }
  }

  const total = source === 'admin' && input.total_override != null ? input.total_override : (price.total ?? 0);
  const rows = await db.query(
    `select * from studio_private.create_booking(
       $1::uuid, $2::timestamptz, $3::integer, $4::boolean, $5::text::jsonb, $6::numeric, $7::text,
       $8::text, $9::text, $10::text, $11::text, $12::integer, $13::text, $14::boolean, $15::text,
       $16::public.booking_status, $17::uuid, $18::text)`,
    [
      input.service_id,
      input.start_at,
      input.duration_minutes,
      price.withEngineer,
      JSON.stringify(price.options),
      total,
      settings.currency ?? 'EUR',
      input.customer_name,
      input.artist_name,
      input.phone,
      input.email,
      input.participants,
      input.project_description,
      input.whatsapp_consent,
      source,
      input.status ?? 'pending',
      actorId,
      input.admin_notes ?? null,
    ],
  );
  return mapBooking(rows[0]);
}
