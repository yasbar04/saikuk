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
