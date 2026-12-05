-- =============================================================================
-- Tarification v2
--  - tarif dégressif : un prix horaire réduit dès une durée minimale, appliqué
--    à toute la session (ex. 500 DH/h, 450 DH/h dès 2 h) ;
--  - ingénieur du son « tout compris » : son tarif horaire remplace celui de la
--    salle au lieu de s'y ajouter (ex. 800 DH/h location comprise) ;
--  - prestations « sur devis » (pricing_type = 'quote') ;
--  - prestations sans réservation de créneau (booking_mode = 'request') :
--    demande de devis ou prise de contact via WhatsApp ;
--  - matériel compris dans la location, affiché sur la fiche.
-- =============================================================================

alter type public.pricing_type add value if not exists 'quote';

alter table public.services
  add column if not exists tier_min_duration integer check (tier_min_duration between 15 and 1440),
  add column if not exists tier_price numeric(10,2) check (tier_price >= 0),
  add column if not exists engineer_replaces_price boolean not null default false,
  add column if not exists booking_mode text not null default 'slot' check (booking_mode in ('slot', 'request')),
  add column if not exists cta_label text check (char_length(cta_label) <= 40),
  add column if not exists equipment_included text check (char_length(equipment_included) <= 600);

alter table public.services
  add constraint services_tier_complete check ((tier_min_duration is null) = (tier_price is null));

-- Réservation d'une prestation sur devis : le montant reste à établir.
alter table public.bookings
  add column if not exists quote_required boolean not null default false;

-- -----------------------------------------------------------------------------
-- create_booking : refuse les prestations sans créneau, marque les devis.
-- (Corps identique à la version précédente, hors lignes signalées « v2 ».)
-- -----------------------------------------------------------------------------
create or replace function studio_private.create_booking(
  p_service_id      uuid,
  p_start_at        timestamptz,
  p_duration        integer,
  p_with_engineer   boolean,
  p_options         jsonb,
  p_total           numeric,
  p_currency        text,
  p_customer_name   text,
  p_artist_name     text,
  p_phone           text,
  p_email           text,
  p_participants    integer,
  p_project         text,
  p_whatsapp_consent boolean,
  p_source          text,
  p_status          public.booking_status default 'pending',
  p_actor_id        uuid default null,
  p_admin_notes     text default null
) returns public.bookings
language plpgsql as $$
declare
  v_service    public.services%rowtype;
  v_tz         text := studio_private.studio_timezone();
  v_buffer     integer := studio_private.booking_setting('buffer_minutes', 0);
  v_expiry     integer := studio_private.booking_setting('pending_expiry_minutes', 1440);
  v_max_pend   integer := studio_private.booking_setting('max_pending_per_phone', 3);
  v_prefix     text := coalesce(studio_private.setting('booking') ->> 'reference_prefix', 'STUDIO');
  v_end        timestamptz := p_start_at + make_interval(mins => p_duration);
  v_blocked    timestamptz := v_end + make_interval(mins => v_buffer);
  v_booking    public.bookings%rowtype;
  v_pending    integer;
begin
  if p_status not in ('pending', 'confirmed') then
    raise exception 'invalid_status';
  end if;

  perform studio_private.lock_schedule();
  perform studio_private.expire_pending_bookings();

  select * into v_service from public.services where id = p_service_id;
  if not found or (p_source = 'website' and (not v_service.is_active or v_service.booking_mode <> 'slot')) then -- v2
    raise exception 'service_unavailable';
  end if;

  if p_source = 'website' then
    if not exists (
      select 1 from studio_private.available_slots((p_start_at at time zone v_tz)::date, p_duration)
      where slot_start = p_start_at
    ) then
      if studio_private.overlaps_active_booking(p_start_at, v_blocked) then
        raise exception 'slot_unavailable';
      end if;
      if studio_private.overlaps_blocked_slot(p_start_at, v_end) then
        raise exception 'slot_blocked';
      end if;
      raise exception 'outside_opening_hours';
    end if;

    select count(*) into v_pending from public.bookings
     where phone = p_phone and status = 'pending' and expires_at > now();
    if v_pending >= v_max_pend then
      raise exception 'too_many_pending';
    end if;
  end if;

  if studio_private.overlaps_blocked_slot(p_start_at, v_end) then
    raise exception 'slot_blocked';
  end if;

  begin
    insert into public.bookings (
      reference, service_id, service_name, customer_name, artist_name, phone, email,
      participants, project_description, start_at, end_at, blocked_until, duration_minutes,
      with_engineer, total_price, currency, status, source, customer_whatsapp_consent,
      terms_accepted_at, expires_at, admin_notes, quote_required
    ) values (
      v_prefix || '-' || lpad(nextval('public.booking_reference_seq')::text, 6, '0'),
      v_service.id, v_service.name, p_customer_name, nullif(p_artist_name, ''), p_phone, nullif(p_email, ''),
      p_participants, nullif(p_project, ''), p_start_at, v_end, v_blocked, p_duration,
      coalesce(p_with_engineer, false), coalesce(p_total, 0), upper(p_currency), p_status, p_source,
      coalesce(p_whatsapp_consent, false),
      case when p_source = 'website' then now() else null end,
      case when p_status = 'pending' then now() + make_interval(mins => v_expiry) else null end,
      p_admin_notes,
      v_service.pricing_type = 'quote' -- v2
    ) returning * into v_booking;
  exception when exclusion_violation then
    raise exception 'slot_unavailable';
  end;

  insert into public.booking_options (booking_id, option_id, option_name, pricing_type, price)
  select v_booking.id, (o ->> 'option_id')::uuid, o ->> 'option_name',
         coalesce(o ->> 'pricing_type', 'fixed')::public.pricing_type, (o ->> 'price')::numeric
  from jsonb_array_elements(coalesce(p_options, '[]'::jsonb)) as o;

  perform studio_private.log_status(
    v_booking.id, null, v_booking.status,
    case when p_source = 'admin' then 'admin' else 'customer' end,
    p_actor_id, case when p_source = 'admin' then 'Réservation ajoutée manuellement' else 'Demande envoyée depuis le site' end
  );

  if p_source = 'website' then
    insert into public.notification_logs (booking_id, notification_type, recipient, status)
    values (v_booking.id, 'owner_new_booking', 'owner', 'pending');
  end if;

  return v_booking;
end $$;

revoke execute on all functions in schema studio_private from public, anon, authenticated;
