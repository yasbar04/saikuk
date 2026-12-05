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
