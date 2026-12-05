-- =============================================================================
-- STUDIO — Fonctions métier (réservations, disponibilités, expiration)
--
-- Toutes les fonctions vivent dans le schéma privé `studio_private`, qui n'est
-- PAS exposé par l'API Data de Supabase : seul le backend (Cloudflare Worker,
-- connecté avec le rôle propriétaire) peut les appeler.
--
-- Concurrence : toute écriture qui modifie l'occupation du planning prend le
-- même verrou consultatif transactionnel (pg_advisory_xact_lock). Les
-- réservations et les blocages manuels sont donc vérifiés de façon cohérente,
-- même sous requêtes simultanées. La contrainte d'exclusion
-- bookings_no_overlap reste la garantie finale entre réservations.
-- =============================================================================

create schema if not exists studio_private;

-- Clé du verrou consultatif partagé par toutes les écritures du planning.
create or replace function studio_private.lock_schedule() returns void
language sql as $$
  select pg_advisory_xact_lock(727274001);
$$;

-- Lecture d'un paramètre (site_settings) ------------------------------------
create or replace function studio_private.setting(p_key text) returns jsonb
language sql stable as $$
  select value from public.site_settings where key = p_key;
$$;

create or replace function studio_private.booking_setting(p_key text, p_default integer) returns integer
language sql stable as $$
  select coalesce((studio_private.setting('booking') ->> p_key)::integer, p_default);
$$;

create or replace function studio_private.studio_timezone() returns text
language sql stable as $$
  select coalesce(studio_private.setting('timezone') #>> '{}', 'Europe/Paris');
$$;

-- Créneau bloqué par un blocage manuel ? ------------------------------------
create or replace function studio_private.overlaps_blocked_slot(p_start timestamptz, p_end timestamptz)
returns boolean language sql stable as $$
  select exists (
    select 1 from public.blocked_slots x
    where tstzrange(x.start_at, x.end_at, '[)') && tstzrange(p_start, p_end, '[)')
  );
$$;

-- Créneau occupé par une réservation active ? --------------------------------
-- Une demande en attente dont le délai est dépassé ne bloque plus le créneau,
-- même si la tâche planifiée ne l'a pas encore marquée « expirée ».
create or replace function studio_private.overlaps_active_booking(
  p_start timestamptz, p_blocked_until timestamptz, p_exclude uuid default null
) returns boolean language sql stable as $$
  select exists (
    select 1 from public.bookings b
    where b.status in ('pending', 'confirmed')
      and (b.status = 'confirmed' or b.expires_at is null or b.expires_at > now())
      and b.id is distinct from p_exclude
      and tstzrange(b.start_at, b.blocked_until, '[)') && tstzrange(p_start, p_blocked_until, '[)')
  );
$$;

-- -----------------------------------------------------------------------------
-- Créneaux disponibles pour une date locale (fuseau du studio) et une durée.
-- Tient compte : horaires d'ouverture, réservations confirmées, demandes en
-- attente non expirées, blocages manuels, durée, temps de préparation,
-- délai minimal de prévenance et horizon maximal de réservation.
-- Ne retourne AUCUNE information sur les autres clients.
-- -----------------------------------------------------------------------------
create or replace function studio_private.available_slots(
  p_date date, p_duration integer, p_exclude uuid default null
) returns table (slot_start timestamptz, slot_end timestamptz)
language plpgsql stable as $$
declare
  v_tz         text    := studio_private.studio_timezone();
  v_step       integer := studio_private.booking_setting('slot_step_minutes', 30);
  v_buffer     integer := studio_private.booking_setting('buffer_minutes', 0);
  v_notice     integer := studio_private.booking_setting('min_notice_minutes', 120);
  v_max_days   integer := studio_private.booking_setting('max_days_ahead', 120);
  v_oh         public.opening_hours%rowtype;
  v_open       timestamptz;
  v_close      timestamptz;
  v_today      date    := (now() at time zone v_tz)::date;
  v_dur        interval := make_interval(mins => p_duration);
begin
  if p_duration is null or p_duration <= 0 then
    return;
  end if;
  if p_date < v_today or p_date > v_today + v_max_days then
    return;
  end if;

  select * into v_oh from public.opening_hours where day_of_week = extract(isodow from p_date)::smallint;
  if not found or v_oh.is_closed then
    return;
  end if;

  v_open := (p_date + v_oh.opening_time) at time zone v_tz;
  if v_oh.closing_time <= v_oh.opening_time then
    v_close := ((p_date + 1) + v_oh.closing_time) at time zone v_tz; -- fermeture après minuit
  else
    v_close := (p_date + v_oh.closing_time) at time zone v_tz;
  end if;

  return query
    select s, s + v_dur
    from generate_series(v_open, v_close - v_dur, make_interval(mins => v_step)) as s
    where s >= now() + make_interval(mins => v_notice)
      and not studio_private.overlaps_blocked_slot(s, s + v_dur)
      and not studio_private.overlaps_active_booking(s, s + v_dur + make_interval(mins => v_buffer), p_exclude)
    order by s;
end $$;

-- Nombre de créneaux disponibles par jour sur une période (vue calendrier).
create or replace function studio_private.availability_summary(
  p_from date, p_to date, p_duration integer
) returns table (day date, slots integer)
language sql stable as $$
  select d::date, (select count(*)::integer from studio_private.available_slots(d::date, p_duration))
  from generate_series(p_from, least(p_to, p_from + 62), interval '1 day') as d;
$$;

-- -----------------------------------------------------------------------------
-- Historique des statuts
-- -----------------------------------------------------------------------------
create or replace function studio_private.log_status(
  p_booking uuid, p_from public.booking_status, p_to public.booking_status,
  p_actor text, p_actor_id uuid, p_note text
) returns void language sql as $$
  insert into public.booking_status_history (booking_id, from_status, to_status, actor, actor_id, note)
  values (p_booking, p_from, p_to, p_actor, p_actor_id, p_note);
$$;

-- -----------------------------------------------------------------------------
-- Expiration des demandes en attente (appelée par la tâche planifiée et avant
-- chaque écriture du planning).
-- -----------------------------------------------------------------------------
create or replace function studio_private.expire_pending_bookings() returns integer
language plpgsql as $$
declare
  v_count integer;
begin
  with expired as (
    update public.bookings
       set status = 'expired'
     where status = 'pending' and expires_at is not null and expires_at <= now()
    returning id
  ), logged as (
    insert into public.booking_status_history (booking_id, from_status, to_status, actor, note)
    select id, 'pending', 'expired', 'system', 'Délai de réponse dépassé' from expired
    returning 1
  )
  select count(*) into v_count from logged;
  return v_count;
end $$;

-- Sessions confirmées passées => « Terminée ».
create or replace function studio_private.complete_past_bookings() returns integer
language plpgsql as $$
declare
  v_count integer;
begin
  with done as (
    update public.bookings set status = 'completed'
     where status = 'confirmed' and end_at < now()
    returning id
  ), logged as (
    insert into public.booking_status_history (booking_id, from_status, to_status, actor, note)
    select id, 'confirmed', 'completed', 'system', 'Session terminée' from done
    returning 1
  )
  select count(*) into v_count from logged;
  return v_count;
end $$;

-- -----------------------------------------------------------------------------
-- Création atomique d'une réservation.
-- Le prix est calculé par le backend à partir des tarifs en base (jamais à
-- partir des données envoyées par le navigateur) puis transmis ici.
-- Erreurs métier levées (message) :
--   slot_unavailable, slot_blocked, outside_opening_hours, too_many_pending,
--   service_unavailable
-- -----------------------------------------------------------------------------
create or replace function studio_private.create_booking(
  p_service_id      uuid,
  p_start_at        timestamptz,
  p_duration        integer,
  p_with_engineer   boolean,
  p_options         jsonb,          -- [{option_id, option_name, pricing_type, price}]
  p_total           numeric,
  p_currency        text,
  p_customer_name   text,
  p_artist_name     text,
  p_phone           text,
  p_email           text,
  p_participants    integer,
  p_project         text,
  p_whatsapp_consent boolean,
  p_source          text,           -- 'website' | 'admin'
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
  if not found or (p_source = 'website' and not v_service.is_active) then
    raise exception 'service_unavailable';
  end if;

  if p_source = 'website' then
    -- Le créneau doit faire partie des créneaux publiquement proposés.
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

    -- Anti-spam : nombre limité de demandes en attente par numéro.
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
      terms_accepted_at, expires_at, admin_notes
    ) values (
      v_prefix || '-' || lpad(nextval('public.booking_reference_seq')::text, 6, '0'),
      v_service.id, v_service.name, p_customer_name, nullif(p_artist_name, ''), p_phone, nullif(p_email, ''),
      p_participants, nullif(p_project, ''), p_start_at, v_end, v_blocked, p_duration,
      coalesce(p_with_engineer, false), p_total, upper(p_currency), p_status, p_source,
      coalesce(p_whatsapp_consent, false),
      case when p_source = 'website' then now() else null end,
      case when p_status = 'pending' then now() + make_interval(mins => v_expiry) else null end,
      p_admin_notes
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

  -- Boîte d'envoi (outbox) : la notification au propriétaire est enregistrée dans
  -- la même transaction que la réservation. Son envoi a lieu après validation ;
  -- un échec WhatsApp ne peut donc jamais annuler la réservation.
  if p_source = 'website' then
    insert into public.notification_logs (booking_id, notification_type, recipient, status)
    values (v_booking.id, 'owner_new_booking', 'owner', 'pending');
  end if;

  return v_booking;
end $$;

-- -----------------------------------------------------------------------------
-- Transitions de statut contrôlées.
--   pending   -> confirmed | rejected | cancelled | expired
--   confirmed -> cancelled | completed
--   expired   -> confirmed (uniquement si p_allow_expired, avec nouvelle
--                vérification de disponibilité) | rejected
-- Erreurs : booking_not_found, already_in_status, invalid_transition,
--           booking_expired, slot_unavailable, slot_blocked
-- -----------------------------------------------------------------------------
create or replace function studio_private.transition_booking(
  p_id uuid,
  p_to public.booking_status,
  p_actor text,
  p_actor_id uuid default null,
  p_note text default null,
  p_allow_expired boolean default false
) returns public.bookings
language plpgsql as $$
declare
  v_b       public.bookings%rowtype;
  v_from    public.booking_status;
  v_allowed public.booking_status[];
  v_notif   jsonb := coalesce(studio_private.setting('notifications'), '{}'::jsonb);
begin
  perform studio_private.lock_schedule();
  perform studio_private.expire_pending_bookings();

  select * into v_b from public.bookings where id = p_id for update;
  if not found then
    raise exception 'booking_not_found';
  end if;
  v_from := v_b.status;

  if v_from = p_to then
    raise exception 'already_in_status';
  end if;

  v_allowed := case v_from
    when 'pending'   then array['confirmed', 'rejected', 'cancelled', 'expired']::public.booking_status[]
    when 'confirmed' then array['cancelled', 'completed']::public.booking_status[]
    when 'expired'   then array['confirmed', 'rejected']::public.booking_status[]
    else array[]::public.booking_status[]
  end;
  if not (p_to = any (v_allowed)) then
    raise exception 'invalid_transition';
  end if;

  if v_from = 'expired' and p_to = 'confirmed' then
    if not p_allow_expired then
      raise exception 'booking_expired';
    end if;
    if studio_private.overlaps_active_booking(v_b.start_at, v_b.blocked_until, v_b.id) then
      raise exception 'slot_unavailable';
    end if;
  end if;

  if p_to = 'confirmed' and studio_private.overlaps_blocked_slot(v_b.start_at, v_b.end_at) then
    raise exception 'slot_blocked';
  end if;

  begin
    update public.bookings
       set status = p_to,
           expires_at = case when p_to = 'pending' then expires_at else null end
     where id = p_id
    returning * into v_b;
  exception when exclusion_violation then
    raise exception 'slot_unavailable';
  end;

  perform studio_private.log_status(p_id, v_from, p_to, p_actor, p_actor_id, p_note);

  -- Notification client (si consentement + fonctionnalité activée).
  if p_to in ('confirmed', 'rejected')
     and v_b.customer_whatsapp_consent
     and v_b.phone is not null
     and coalesce((v_notif ->> 'customer_enabled')::boolean, false) then
    insert into public.notification_logs (booking_id, notification_type, recipient, status)
    values (p_id, case when p_to = 'confirmed' then 'customer_confirmed' else 'customer_rejected' end,
            v_b.phone, 'pending')
    on conflict do nothing;
  end if;

  return v_b;
end $$;

-- -----------------------------------------------------------------------------
-- Modification d'un créneau (administration).
-- -----------------------------------------------------------------------------
create or replace function studio_private.reschedule_booking(
  p_id uuid, p_start_at timestamptz, p_duration integer, p_total numeric, p_actor_id uuid
) returns public.bookings
language plpgsql as $$
declare
  v_b      public.bookings%rowtype;
  v_buffer interval;
  v_end    timestamptz := p_start_at + make_interval(mins => p_duration);
begin
  perform studio_private.lock_schedule();
  perform studio_private.expire_pending_bookings();

  select * into v_b from public.bookings where id = p_id for update;
  if not found then
    raise exception 'booking_not_found';
  end if;
  if v_b.status not in ('pending', 'confirmed') then
    raise exception 'invalid_transition';
  end if;
  if studio_private.overlaps_blocked_slot(p_start_at, v_end) then
    raise exception 'slot_blocked';
  end if;

  v_buffer := v_b.blocked_until - v_b.end_at;
  begin
    update public.bookings
       set start_at = p_start_at, end_at = v_end, blocked_until = v_end + v_buffer,
           duration_minutes = p_duration, total_price = coalesce(p_total, total_price)
     where id = p_id
    returning * into v_b;
  exception when exclusion_violation then
    raise exception 'slot_unavailable';
  end;

  perform studio_private.log_status(p_id, v_b.status, v_b.status, 'admin', p_actor_id,
    'Créneau modifié : ' || to_char(p_start_at at time zone studio_private.studio_timezone(), 'DD/MM/YYYY HH24:MI'));
  return v_b;
end $$;

-- -----------------------------------------------------------------------------
-- Blocage manuel d'un créneau ou d'une période (administration).
-- Refusé s'il chevauche une réservation active, sauf p_force.
-- -----------------------------------------------------------------------------
create or replace function studio_private.create_blocked_slot(
  p_start timestamptz, p_end timestamptz, p_reason text, p_all_day boolean, p_actor_id uuid, p_force boolean default false
) returns public.blocked_slots
language plpgsql as $$
declare
  v_row public.blocked_slots%rowtype;
begin
  if p_end <= p_start then
    raise exception 'invalid_range';
  end if;
  perform studio_private.lock_schedule();
  perform studio_private.expire_pending_bookings();

  if not p_force and studio_private.overlaps_active_booking(p_start, p_end) then
    raise exception 'conflicts_with_booking';
  end if;

  insert into public.blocked_slots (start_at, end_at, reason, all_day, created_by)
  values (p_start, p_end, nullif(p_reason, ''), coalesce(p_all_day, false), p_actor_id)
  returning * into v_row;
  return v_row;
end $$;

-- -----------------------------------------------------------------------------
-- Conservation des données : anonymisation des réservations anciennes.
-- -----------------------------------------------------------------------------
create or replace function studio_private.apply_retention_policy() returns integer
language plpgsql as $$
declare
  v_months integer := coalesce((studio_private.setting('privacy') ->> 'retention_months')::integer, 24);
  v_count  integer;
begin
  update public.bookings
     set customer_name = 'Client anonymisé', artist_name = null, phone = null, email = null,
         project_description = null, admin_notes = null, anonymized_at = now()
   where anonymized_at is null
     and status in ('rejected', 'cancelled', 'completed', 'expired')
     and end_at < now() - make_interval(months => v_months);
  get diagnostics v_count = row_count;

  update public.notification_logs set recipient = 'anonymisé'
   where booking_id in (select id from public.bookings where anonymized_at is not null)
     and recipient <> 'anonymisé';

  delete from public.webhook_events where received_at < now() - interval '30 days';
  return v_count;
end $$;
