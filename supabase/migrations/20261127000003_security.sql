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
