-- INSTALLATION COMPLÈTE (à exécuter une seule fois sur un projet Supabase vide)
-- Généré par : node scripts/build-setup-sql.mjs

-- ===== 20261127000001_schema.sql =====
-- =============================================================================
-- STUDIO — Schéma principal
-- Toutes les heures de réservation sont stockées en timestamptz (UTC en base),
-- les prix en numeric(10,2). Le fuseau horaire du studio est un paramètre
-- (site_settings.timezone) utilisé pour interpréter les horaires d'ouverture.
-- =============================================================================

create type public.booking_status as enum (
  'pending',    -- En attente
  'confirmed',  -- Confirmée
  'rejected',   -- Refusée
  'cancelled',  -- Annulée
  'completed',  -- Terminée
  'expired'     -- Expirée
);

create type public.pricing_type as enum ('hourly', 'fixed', 'quote'); -- quote = sur devis

create type public.engineer_mode as enum ('none', 'optional', 'included');

-- Fonction utilitaire : mise à jour automatique de updated_at
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- -----------------------------------------------------------------------------
-- Prestations
-- -----------------------------------------------------------------------------
create table public.services (
  id                    uuid primary key default gen_random_uuid(),
  name                  text not null check (char_length(name) between 1 and 120),
  description           text not null default '' check (char_length(description) <= 2000),
  pricing_type          public.pricing_type not null default 'hourly',
  price                 numeric(10,2) not null check (price >= 0),
  min_duration          integer not null default 60 check (min_duration between 15 and 1440),
  max_duration          integer not null default 240 check (max_duration between 15 and 1440),
  engineer_mode         public.engineer_mode not null default 'none',
  engineer_hourly_price numeric(10,2) not null default 0 check (engineer_hourly_price >= 0),
  image_url             text,
  is_active             boolean not null default true,
  is_demo               boolean not null default false,
  display_order         integer not null default 0,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint services_duration_range check (max_duration >= min_duration)
);
create trigger services_touch before update on public.services
  for each row execute function public.touch_updated_at();

create table public.service_options (
  id            uuid primary key default gen_random_uuid(),
  service_id    uuid not null references public.services(id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 120),
  description   text not null default '' check (char_length(description) <= 500),
  price         numeric(10,2) not null check (price >= 0),
  pricing_type  public.pricing_type not null default 'fixed',
  is_active     boolean not null default true,
  display_order integer not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index service_options_service_idx on public.service_options(service_id);
create trigger service_options_touch before update on public.service_options
  for each row execute function public.touch_updated_at();

-- -----------------------------------------------------------------------------
-- Réservations
-- -----------------------------------------------------------------------------
create sequence public.booking_reference_seq start 1;

create table public.bookings (
  id                         uuid primary key default gen_random_uuid(),
  reference                  text not null unique,
  service_id                 uuid references public.services(id) on delete set null,
  service_name               text not null,               -- copie figée au moment de la réservation
  customer_name              text not null check (char_length(customer_name) between 1 and 120),
  artist_name                text check (char_length(artist_name) <= 120),
  phone                      text check (phone ~ '^\+[1-9][0-9]{6,14}$'), -- null uniquement après anonymisation
  email                      text check (char_length(email) <= 254),
  participants               integer not null default 1 check (participants between 1 and 100),
  project_description        text check (char_length(project_description) <= 2000),
  start_at                   timestamptz not null,
  end_at                     timestamptz not null,
  -- Fin du créneau bloqué = fin de session + temps de préparation (buffer).
  blocked_until              timestamptz not null,
  duration_minutes           integer not null check (duration_minutes > 0),
  with_engineer              boolean not null default false,
  total_price                numeric(10,2) not null check (total_price >= 0),
  currency                   char(3) not null default 'EUR',
  status                     public.booking_status not null default 'pending',
  source                     text not null default 'website' check (source in ('website', 'admin')),
  customer_whatsapp_consent  boolean not null default false,
  terms_accepted_at          timestamptz,
  expires_at                 timestamptz,
  admin_notes                text check (char_length(admin_notes) <= 5000),
  anonymized_at              timestamptz,
  created_at                 timestamptz not null default now(),
  updated_at                 timestamptz not null default now(),
  constraint bookings_time_order check (end_at > start_at and blocked_until >= end_at),
  constraint bookings_website_terms check (source <> 'website' or terms_accepted_at is not null),
  -- PROTECTION ANTI-DOUBLE-RÉSERVATION au niveau PostgreSQL :
  -- deux réservations actives ne peuvent jamais avoir de créneaux (préparation
  -- incluse) qui se chevauchent, même partiellement, même en cas de requêtes
  -- concurrentes. Les demandes expirées/refusées/annulées libèrent le créneau.
  constraint bookings_no_overlap exclude using gist (
    tstzrange(start_at, blocked_until, '[)') with &&
  ) where (status in ('pending', 'confirmed'))
);
create index bookings_start_idx on public.bookings(start_at);
create index bookings_status_idx on public.bookings(status);
create index bookings_phone_idx on public.bookings(phone);
create index bookings_pending_expiry_idx on public.bookings(expires_at) where status = 'pending';
create trigger bookings_touch before update on public.bookings
  for each row execute function public.touch_updated_at();

create table public.booking_options (
  id           uuid primary key default gen_random_uuid(),
  booking_id   uuid not null references public.bookings(id) on delete cascade,
  option_id    uuid references public.service_options(id) on delete set null,
  option_name  text not null,
  pricing_type public.pricing_type not null default 'fixed',
  price        numeric(10,2) not null check (price >= 0)  -- montant facturé pour cette option
);
create index booking_options_booking_idx on public.booking_options(booking_id);

create table public.booking_status_history (
  id          bigint generated always as identity primary key,
  booking_id  uuid not null references public.bookings(id) on delete cascade,
  from_status public.booking_status,
  to_status   public.booking_status not null,
  actor       text not null check (actor in ('customer', 'admin', 'whatsapp', 'system')),
  actor_id    uuid,
  note        text,
  created_at  timestamptz not null default now()
);
create index booking_status_history_booking_idx on public.booking_status_history(booking_id);

-- -----------------------------------------------------------------------------
-- Disponibilités
-- -----------------------------------------------------------------------------
create table public.opening_hours (
  id           smallint generated always as identity primary key,
  day_of_week  smallint not null unique check (day_of_week between 1 and 7), -- ISO : 1 = lundi … 7 = dimanche
  opening_time time not null default '10:00',
  closing_time time not null default '22:00', -- si <= opening_time : fermeture après minuit
  is_closed    boolean not null default false
);

create table public.blocked_slots (
  id         uuid primary key default gen_random_uuid(),
  start_at   timestamptz not null,
  end_at     timestamptz not null,
  reason     text check (char_length(reason) <= 300),
  all_day    boolean not null default false,
  created_by uuid,
  created_at timestamptz not null default now(),
  constraint blocked_slots_order check (end_at > start_at)
);
create index blocked_slots_range_idx on public.blocked_slots using gist (tstzrange(start_at, end_at, '[)'));

-- -----------------------------------------------------------------------------
-- Contenu du site
-- -----------------------------------------------------------------------------
create table public.equipment (
  id            uuid primary key default gen_random_uuid(),
  category      text not null default 'Autres' check (char_length(category) <= 60),
  name          text not null check (char_length(name) between 1 and 120),
  brand         text check (char_length(brand) <= 80),
  model         text check (char_length(model) <= 120),
  description   text check (char_length(description) <= 600),
  image_url     text,
  display_order integer not null default 0,
  is_active     boolean not null default true,
  is_demo       boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create trigger equipment_touch before update on public.equipment
  for each row execute function public.touch_updated_at();

create table public.gallery (
  id            uuid primary key default gen_random_uuid(),
  image_url     text not null,
  alt_text      text not null default '' check (char_length(alt_text) <= 300),
  category      text check (char_length(category) <= 60),
  display_order integer not null default 0,
  is_active     boolean not null default true,
  is_demo       boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create trigger gallery_touch before update on public.gallery
  for each row execute function public.touch_updated_at();

create table public.portfolio (
  id            uuid primary key default gen_random_uuid(),
  title         text not null check (char_length(title) between 1 and 160),
  artist        text check (char_length(artist) <= 120),
  description   text check (char_length(description) <= 600),
  media_url     text not null,
  media_type    text not null check (media_type in ('spotify', 'soundcloud', 'youtube', 'audio')),
  image_url     text,
  display_order integer not null default 0,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create trigger portfolio_touch before update on public.portfolio
  for each row execute function public.touch_updated_at();

-- Paramètres clé/valeur. is_public = lisible par les visiteurs.
create table public.site_settings (
  key        text primary key check (key ~ '^[a-z_]{1,64}$'),
  value      jsonb not null,
  is_public  boolean not null default true,
  updated_at timestamptz not null default now()
);
create trigger site_settings_touch before update on public.site_settings
  for each row execute function public.touch_updated_at();

-- -----------------------------------------------------------------------------
-- Notifications & webhooks
-- -----------------------------------------------------------------------------
create table public.notification_logs (
  id                  uuid primary key default gen_random_uuid(),
  booking_id          uuid references public.bookings(id) on delete cascade,
  notification_type   text not null check (notification_type in
                        ('owner_new_booking', 'customer_confirmed', 'customer_rejected', 'owner_ack')),
  channel             text not null default 'whatsapp',
  recipient           text not null,
  provider_message_id text,
  status              text not null default 'pending' check (status in
                        ('pending', 'sending', 'sent', 'delivered', 'read', 'failed', 'simulated')),
  attempts            integer not null default 0,
  error_code          text,
  error_message       text,
  next_retry_at       timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
-- Protection contre les envois multiples : une seule notification de chaque
-- type transactionnel par réservation (les renvois réutilisent la même ligne).
create unique index notification_logs_unique_per_booking
  on public.notification_logs(booking_id, notification_type)
  where notification_type in ('owner_new_booking', 'customer_confirmed', 'customer_rejected');
create index notification_logs_provider_idx on public.notification_logs(provider_message_id);
create index notification_logs_retry_idx on public.notification_logs(status, next_retry_at);
create trigger notification_logs_touch before update on public.notification_logs
  for each row execute function public.touch_updated_at();

-- Déduplication des événements webhook (Meta peut renvoyer plusieurs fois).
create table public.webhook_events (
  id          text primary key,
  kind        text not null,
  received_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- Administrateurs autorisés (liste blanche, aucune inscription publique)
-- -----------------------------------------------------------------------------
create table public.admin_users (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  email      text not null,
  created_at timestamptz not null default now()
);


-- ===== 20261127000002_booking_functions.sql =====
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


-- ===== 20261127000003_security.sql =====
-- =============================================================================
-- STUDIO — Sécurité : Row Level Security et privilèges
--
-- Principe : les clés publiques Supabase (anon / publishable) sont visibles
-- dans le navigateur. Tout ce qui n'est pas explicitement autorisé ci-dessous
-- est donc refusé. Les réservations, coordonnées clients, notes internes,
-- journaux de notifications et administrateurs ne sont JAMAIS lisibles avec
-- ces clés. Le backend (Cloudflare Worker) utilise une connexion serveur.
-- =============================================================================

-- RLS activée partout ---------------------------------------------------------
alter table public.services               enable row level security;
alter table public.service_options        enable row level security;
alter table public.bookings               enable row level security;
alter table public.booking_options        enable row level security;
alter table public.booking_status_history enable row level security;
alter table public.opening_hours          enable row level security;
alter table public.blocked_slots          enable row level security;
alter table public.equipment              enable row level security;
alter table public.gallery                enable row level security;
alter table public.portfolio              enable row level security;
alter table public.site_settings          enable row level security;
alter table public.notification_logs      enable row level security;
alter table public.webhook_events         enable row level security;
alter table public.admin_users            enable row level security;

-- Aucun privilège par défaut pour les rôles publics ---------------------------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

-- Schéma privé : inaccessible aux rôles publics
revoke all on schema studio_private from public, anon, authenticated;
revoke execute on all functions in schema studio_private from public, anon, authenticated;

-- Lecture publique limitée au contenu vitrine ---------------------------------
grant select on public.services, public.service_options, public.equipment, public.gallery,
                public.portfolio, public.opening_hours, public.site_settings
  to anon, authenticated;

create policy "Prestations actives publiques" on public.services
  for select to anon, authenticated using (is_active);

create policy "Options actives publiques" on public.service_options
  for select to anon, authenticated
  using (is_active and exists (select 1 from public.services s where s.id = service_id and s.is_active));

create policy "Équipements actifs publics" on public.equipment
  for select to anon, authenticated using (is_active);

create policy "Galerie active publique" on public.gallery
  for select to anon, authenticated using (is_active);

create policy "Portfolio actif public" on public.portfolio
  for select to anon, authenticated using (is_active);

create policy "Horaires publics" on public.opening_hours
  for select to anon, authenticated using (true);

create policy "Paramètres publics" on public.site_settings
  for select to anon, authenticated using (is_public);

-- bookings, booking_options, booking_status_history, blocked_slots,
-- notification_logs, webhook_events, admin_users : aucune policy => accès refusé.


-- ===== 20261127000004_storage.sql =====
-- =============================================================================
-- STUDIO — Supabase Storage
-- Bucket public en lecture (photos du site). Les écritures passent uniquement
-- par le backend (clé serveur), qui vérifie le type réel et la taille des
-- fichiers. Les limites ci-dessous sont une seconde barrière côté Supabase.
-- SVG exclu volontairement (risque XSS).
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'media', 'media', true, 8388608,
  array['image/webp', 'image/avif', 'image/jpeg', 'image/png', 'video/mp4', 'video/webm']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;


-- ===== 20261205000005_pricing_v2.sql =====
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


-- ===== seed.sql =====
-- =============================================================================
-- STUDIO — Données de démonstration
-- Tout ce qui est marqué is_demo = true ou « [À compléter] » doit être remplacé
-- depuis l'espace /admin. Aucune donnée réelle (clients, artistes, références,
-- équipements du studio) n'est inventée ici.
-- =============================================================================

-- Paramètres --------------------------------------------------------------------
insert into public.site_settings (key, value, is_public) values
('studio', '{
  "name": "Saikuk",
  "logo_url": "/images/brand/logo-light.png",
  "tagline": "Votre son. Notre expertise.",
  "description": "Studio d''enregistrement, de mixage et de production musicale. Texte de démonstration à remplacer depuis l''administration.",
  "city": "[Ville à compléter]"
}', true),
('hero', '{
  "title_line1": "Votre son.",
  "title_line2": "Notre expertise.",
  "text": "Enregistrement, mixage, mastering et production dans un espace pensé pour les artistes. Réservez votre session en ligne, nous confirmons rapidement.",
  "image_url": "/images/saikuk/salle-podcast.webp",
  "image_mobile_url": null,
  "video_url": null,
  "poster_url": "/images/saikuk/salle-podcast.webp"
}', true),
('about', '{
  "title": "Un lieu dédié au son",
  "intro": "Présentation de démonstration. Décrivez ici l''identité du studio, son histoire et sa manière de travailler avec les artistes.",
  "pillars": [
    {"title": "Environnement", "text": "Un cadre calme et maîtrisé pour se concentrer sur la musique. [À compléter]"},
    {"title": "Expertise", "text": "Prise de son, mixage et direction artistique. [À compléter]"},
    {"title": "Espaces", "text": "Cabine d''enregistrement, régie et espace de production. [À compléter]"},
    {"title": "Accompagnement", "text": "De la première prise à la version finale, à votre rythme. [À compléter]"},
    {"title": "Installations", "text": "Traitement acoustique et chaîne d''écoute calibrée. [À compléter]"}
  ],
  "images": ["/images/saikuk/salle-mixage.webp", "/images/saikuk/salle-podcast.webp"]
}', true),
('contact', '{
  "address": "[Adresse du studio à compléter]",
  "phone": null,
  "email": null,
  "whatsapp": null,
  "instagram": null,
  "tiktok": null,
  "maps_query": null
}', true),
('timezone', '"Europe/Paris"', true),
('currency', '"MAD"', true),
('locale', '"fr-FR"', true),
('theme', '{"accent": "#FF4D1F"}', true),
('sections', '{"portfolio_enabled": false}', true),
('booking', '{
  "slot_step_minutes": 30,
  "duration_step_minutes": 60,
  "buffer_minutes": 15,
  "pending_expiry_minutes": 1440,
  "min_notice_minutes": 120,
  "max_days_ahead": 120,
  "max_participants": 8,
  "max_duration_minutes": 720,
  "max_pending_per_phone": 3,
  "reference_prefix": "SAIKUK",
  "default_country_code": "+33"
}', true),
('legal', '{
  "notice": "MENTIONS LÉGALES — modèle à compléter\n\nÉditeur du site : [Raison sociale], [forme juridique] au capital de [montant], immatriculée sous le numéro [SIREN/SIRET].\nSiège : [adresse].\nDirecteur de la publication : [nom].\nContact : [e-mail / téléphone].\n\nHébergement : Cloudflare, Inc., 101 Townsend St, San Francisco, CA 94107, États-Unis.\nBase de données : Supabase, Inc.\n\nCe modèle doit être vérifié et complété avant la mise en ligne.",
  "privacy": "POLITIQUE DE CONFIDENTIALITÉ — modèle à compléter\n\nDonnées collectées : nom, téléphone, e-mail (facultatif), nom d''artiste (facultatif), description du projet (facultative), date et heure de la session.\n\nFinalité : traiter et confirmer votre demande de réservation. Base légale : mesures précontractuelles prises à votre demande.\n\nDestinataires : l''équipe du studio uniquement. Les demandes sont transmises au studio via WhatsApp Business (Meta). Si vous y consentez, vous pouvez recevoir la confirmation de votre réservation sur WhatsApp.\n\nDurée de conservation : les données des réservations terminées, refusées, annulées ou expirées sont anonymisées automatiquement après 24 mois.\n\nVos droits : accès, rectification, effacement, opposition, limitation et portabilité, en écrivant à [contact]. Vous pouvez également saisir la CNIL.\n\nCe modèle doit être vérifié et complété avant la mise en ligne.",
  "terms": "CONDITIONS DE RÉSERVATION — modèle à compléter\n\n1. Toute demande envoyée depuis le site est une demande de réservation : elle n''est définitive qu''après confirmation par le studio.\n2. Le créneau est réservé temporairement pendant 24 heures. Sans confirmation dans ce délai, la demande expire.\n3. Le prix affiché est une estimation calculée selon le tarif en vigueur ; il est confirmé par le studio. Aucun paiement en ligne : le règlement se fait au studio.\n4. Annulation : [conditions à compléter].\n5. Retard : [conditions à compléter].\n6. Le matériel du studio doit être utilisé avec soin ; toute dégradation pourra être facturée.\n\nCe modèle doit être vérifié et complété avant la mise en ligne."
}', true),
('seo', '{
  "title": "Saikuk — Studio d''enregistrement, mixage et production musicale",
  "description": "Studio d''enregistrement, salles DJ, plateau podcast, mixage et mastering. Réservez votre session en ligne.",
  "site_url": "https://www.nomdustudio.com",
  "og_image": "/images/og-default.jpg"
}', true),
('notifications', '{"customer_enabled": false}', false),
('privacy', '{"retention_months": 24}', false)
on conflict (key) do nothing;

-- Horaires d'ouverture (exemple) --------------------------------------------------
insert into public.opening_hours (day_of_week, opening_time, closing_time, is_closed) values
(1, '10:00', '22:00', false),
(2, '10:00', '22:00', false),
(3, '10:00', '22:00', false),
(4, '10:00', '22:00', false),
(5, '10:00', '23:00', false),
(6, '12:00', '23:00', false),
(7, '12:00', '20:00', true)
on conflict (day_of_week) do nothing;

-- Prestations et tarifs (en dirhams) ------------------------------------------------
-- tier_* : tarif dégressif appliqué à toute la session dès tier_min_duration minutes.
-- engineer_replaces_price : avec ingénieur, son tarif horaire remplace celui de la salle.
insert into public.services (id, name, description, pricing_type, price, tier_min_duration, tier_price,
  min_duration, max_duration, engineer_mode, engineer_hourly_price, engineer_replaces_price,
  booking_mode, cta_label, equipment_included, is_demo, display_order) values
('00000000-0000-4000-b000-000000000001', 'Studio d''enregistrement',
  'Chant, rap et production de beats, avec cabine et régie séparées.',
  'hourly', 500, 120, 450, 60, 480, 'optional', 800, true, 'slot', null, null, false, 1),
('00000000-0000-4000-b000-000000000002', 'Salle DJ – Pioneer XDJ-XZ',
  'Entraînement et préparation de sets DJ.',
  'hourly', 250, 120, 200, 60, 480, 'none', 0, false, 'slot', null,
  'Pioneer XDJ-XZ, enceintes Yamaha HS8', false, 2),
('00000000-0000-4000-b000-000000000003', 'Grand setup DJ',
  'Préparation de sets, avec la possibilité de filmer votre mix (tournage non compris).',
  'hourly', 600, 120, 500, 60, 480, 'none', 0, false, 'slot', null,
  '2 Pioneer CDJ-3000, 2 Pioneer CDJ-2000NXS2, table de mixage Pioneer DJM-V10, effets Pioneer RMX-1000, pédale Teile Revolo', false, 3),
('00000000-0000-4000-b000-000000000004', 'Plateau podcast',
  'Jusqu''à 4 voix, son et vidéo multicaméras.',
  'quote', 0, null, null, 60, 240, 'none', 0, false, 'slot', null, null, false, 4),
('00000000-0000-4000-b000-000000000005', 'Mixage et mastering',
  'Votre titre mixé et masterisé, prêt pour les plateformes.',
  'quote', 0, null, null, 60, 60, 'none', 0, false, 'request', 'Demander un devis', null, false, 5),
('00000000-0000-4000-b000-000000000006', 'Saikuk Record',
  'Production, accompagnement et sortie de projet.',
  'quote', 0, null, null, 60, 60, 'none', 0, false, 'request', 'Nous contacter', null, false, 6)
on conflict (id) do nothing;

-- Équipements du studio (photos fournies par le studio) ------------------------
insert into public.equipment (category, name, brand, model, description, image_url, is_demo, display_order) values
('Production', 'Contrôleur Ableton Push', 'Ableton', 'Push', 'Contrôleur de production et de performance pour Ableton Live.', '/images/saikuk/equipements/ableton-push.webp', false, 1),
('Production', 'Station MPC Live II', 'Akai Professional', 'MPC Live II', 'Station de production autonome à pads, pour composer sans ordinateur.', '/images/saikuk/equipements/akai-mpc-live-2.webp', false, 2),
('Claviers', 'Clavier maître MIDI', 'M-Audio', null, 'Clavier maître avec pads et contrôleurs assignables.', '/images/saikuk/equipements/m-audio-clavier.webp', false, 3),
('Microphones', 'Micro à condensateur', null, null, 'Micro de studio pour la prise de voix, avec suspension.', '/images/saikuk/equipements/micro-condensateur.webp', false, 4),
('Consoles DJ', 'Système DJ XDJ-XZ', 'Pioneer DJ', 'XDJ-XZ', 'Système DJ tout-en-un quatre voies.', '/images/saikuk/equipements/pioneer-xdj-xz.webp', false, 5),
('Interfaces audio', 'Interface Quantum 2626', 'PreSonus', 'Quantum 2626', 'Interface audio Thunderbolt pour enregistrer plusieurs sources à la fois.', '/images/saikuk/equipements/presonus-quantum-2626.webp', false, 6),
('Synthétiseurs', 'Synthétiseur de basse TD-3', 'Behringer', 'TD-3', 'Synthétiseur analogique de lignes de basse acides.', '/images/saikuk/equipements/behringer-td-3.webp', false, 7),
('Enceintes de monitoring', 'Moniteurs de studio HS8', 'Yamaha', 'HS8', 'Enceintes de monitoring actives 8 pouces pour une écoute fidèle.', '/images/saikuk/equipements/yamaha-hs8.webp', false, 8);

-- Galerie de démonstration ------------------------------------------------------------
insert into public.gallery (image_url, alt_text, category, is_demo, display_order) values
('/images/saikuk/salle-podcast.webp', 'Salle de podcast : fauteuils en cuir rouge, tapis berbère et lumière chaude', 'Espaces', false, -2),
('/images/saikuk/salle-mixage.webp', 'Salle de mixage : platines DJ sur un meuble en mosaïque rouge et blanche', 'Espaces', false, -1),
('/images/demo/gallery-1.webp', 'Photo de démonstration — Régie avec console et écoutes de proximité', 'Régie', true, 1),
('/images/demo/gallery-2.webp', 'Photo de démonstration — Console numérique éclairée en bleu', 'Équipements', true, 2),
('/images/demo/gallery-3.webp', 'Photo de démonstration — Salle de prise avec batterie, lumière chaude', 'Espaces', true, 3),
('/images/demo/gallery-4.webp', 'Photo de démonstration — Contrôleur DJ dans la pénombre', 'Équipements', true, 4),
('/images/demo/gallery-5.webp', 'Photo de démonstration — Casque de studio posé sur un tissu noir', 'Équipements', true, 5),
('/images/demo/gallery-6.webp', 'Photo de démonstration — Console de mixage dans la pénombre', 'Régie', true, 6);
