import type { MediaType } from '@shared/types';

export const cn = (...classes: (string | false | null | undefined)[]) => classes.filter(Boolean).join(' ');

export const digitsOnly = (v: string | null | undefined) => (v ?? '').replace(/\D/g, '');

/** Lien de contact WhatsApp classique (indépendant des notifications automatiques). */
export function whatsappLink(phone: string | null | undefined, text?: string): string | null {
  const d = digitsOnly(phone);
  if (!d) return null;
  return `https://wa.me/${d}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}

export function directionsLink(query: string | null | undefined): string | null {
  if (!query || query.includes('[')) return null;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(query)}`;
}

/** Affichage d'un numéro E.164 : +33612345678 → +33 6 12 34 56 78 */
export function formatPhone(e164: string | null | undefined): string {
  if (!e164) return '';
  const m = /^\+33(\d)(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(e164);
  if (m) return `+33 ${m.slice(1).join(' ')}`;
  return e164.replace(/^(\+\d{1,3})(\d+)$/, (_, cc: string, rest: string) => `${cc} ${rest.replace(/(\d{2,3})(?=\d)/g, '$1 ')}`);
}

/** Convertit un lien Spotify / SoundCloud / YouTube en URL d'intégration sûre. */
export function embedUrl(type: MediaType, url: string): string | null {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:') return null;
    if (type === 'spotify' && u.hostname === 'open.spotify.com') {
      const path = u.pathname.replace(/^\/(intl-[a-z]+\/)?/, '/').replace(/^\/embed/, '');
      return `https://open.spotify.com/embed${path}`;
    }
    if (type === 'soundcloud' && /(^|\.)soundcloud\.com$/.test(u.hostname)) {
      return `https://w.soundcloud.com/player/?url=${encodeURIComponent(url)}&color=%23ff4d1f&visual=false&show_comments=false`;
    }
    if (type === 'youtube') {
      let id: string | null = null;
      if (u.hostname === 'youtu.be') id = u.pathname.slice(1);
      else if (/(^|\.)youtube\.com$/.test(u.hostname)) id = u.searchParams.get('v') ?? u.pathname.split('/').pop() ?? null;
      if (id && /^[\w-]{6,20}$/.test(id)) return `https://www.youtube-nocookie.com/embed/${id}`;
    }
  } catch {
    return null;
  }
  return null;
}

export const DAY_LABELS = ['', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
export const DAY_SHORT = ['', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

/** Ajuste une couleur d'accent hexadécimale pour l'appliquer au thème. */
export function applyAccent(hex: string | undefined) {
  if (hex && /^#[0-9a-f]{6}$/i.test(hex)) document.documentElement.style.setProperty('--accent', hex);
}
