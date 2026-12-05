// Téléversement vers Supabase Storage (bucket « media »).
// Le type réel du fichier est déterminé par sa signature binaire (magic bytes),
// pas par l'extension ni par le type annoncé par le navigateur.
import type { Env } from '../env';
import { HttpError } from '../lib/http';

export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

const ascii = (b: Uint8Array, start: number, len: number) => String.fromCharCode(...b.slice(start, start + len));

export function sniffMime(bytes: Uint8Array): { mime: string; ext: string } | null {
  if (bytes.length < 12) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (bytes[0] === 0x89 && ascii(bytes, 1, 3) === 'PNG') return { mime: 'image/png', ext: 'png' };
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') return { mime: 'image/webp', ext: 'webp' };
  if (ascii(bytes, 4, 4) === 'ftyp') {
    const brand = ascii(bytes, 8, 4);
    if (brand === 'avif' || brand === 'avis') return { mime: 'image/avif', ext: 'avif' };
    if (['isom', 'iso2', 'mp41', 'mp42', 'avc1', 'dash', 'M4V '].includes(brand)) return { mime: 'video/mp4', ext: 'mp4' };
  }
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return { mime: 'video/webm', ext: 'webm' };
  return null;
}

const FOLDERS = new Set(['general', 'hero', 'gallery', 'equipment', 'services', 'portfolio', 'logo']);

export async function uploadMedia(env: Env, file: File, folder: string): Promise<{ url: string; path: string; mime: string }> {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) throw new HttpError(503, 'storage_not_configured');
  if (file.size === 0 || file.size > MAX_UPLOAD_BYTES) {
    throw new HttpError(400, 'invalid_file', 'Fichier vide ou supérieur à 8 Mo.');
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffMime(bytes);
  if (!type) throw new HttpError(400, 'invalid_file');

  const safeFolder = FOLDERS.has(folder) ? folder : 'general';
  const path = `${safeFolder}/${new Date().getUTCFullYear()}/${crypto.randomUUID()}.${type.ext}`;
  const res = await fetch(`${env.SUPABASE_URL}/storage/v1/object/media/${path}`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      'content-type': type.mime,
      'cache-control': '31536000',
      'x-upsert': 'false',
    },
    body: bytes,
  });
  if (!res.ok) {
    console.error('[storage] échec du téléversement', res.status, await res.text().catch(() => ''));
    throw new HttpError(502, 'server_error', 'Échec du téléversement.');
  }
  return { url: `${env.SUPABASE_URL}/storage/v1/object/public/media/${path}`, path, mime: type.mime };
}
