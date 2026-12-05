// Outils de dates sans dépendance, basés sur Intl. Toutes les heures sont
// affichées dans le fuseau horaire du studio (paramètre `timezone`), quel que
// soit le fuseau du visiteur.

interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

const partsCache = new Map<string, Intl.DateTimeFormat>();

function partsFormatter(timeZone: string): Intl.DateTimeFormat {
  let f = partsCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    partsCache.set(timeZone, f);
  }
  return f;
}

export function zonedParts(date: Date, timeZone: string): ZonedParts {
  const out: Record<string, number> = {};
  for (const p of partsFormatter(timeZone).formatToParts(date)) {
    if (p.type !== 'literal') out[p.type] = Number(p.value);
  }
  return { year: out.year, month: out.month, day: out.day, hour: out.hour % 24, minute: out.minute, second: out.second };
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Date locale du studio au format YYYY-MM-DD. */
export function zonedDateString(date: Date, timeZone: string): string {
  const p = zonedParts(date, timeZone);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

export function todayInTz(timeZone: string, now = new Date()): string {
  return zonedDateString(now, timeZone);
}

/** Convertit une date + heure locales du studio en instant UTC (ISO). */
export function zonedToUtc(dateStr: string, timeStr: string, timeZone: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  const target = Date.UTC(y, m - 1, d, hh, mm);
  // Deux itérations suffisent à converger, y compris autour des changements d'heure.
  let guess = target;
  for (let i = 0; i < 2; i++) {
    const p = zonedParts(new Date(guess), timeZone);
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
    guess += target - asUtc;
  }
  return new Date(guess).toISOString();
}

export function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

/** Jour ISO de la semaine (1 = lundi … 7 = dimanche) d'une date YYYY-MM-DD. */
export function isoWeekday(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return wd === 0 ? 7 : wd;
}

export function formatTime(iso: string | Date, timeZone: string, locale = 'fr-FR'): string {
  return new Intl.DateTimeFormat(locale, { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(
    new Date(iso),
  );
}

/** « 14h00 » — format horaire utilisé dans les messages WhatsApp. */
export function formatTimeH(iso: string | Date, timeZone: string): string {
  const p = zonedParts(new Date(iso), timeZone);
  return `${p.hour}h${pad(p.minute)}`;
}

export function formatDateLong(iso: string | Date, timeZone: string, locale = 'fr-FR'): string {
  return new Intl.DateTimeFormat(locale, { timeZone, day: 'numeric', month: 'long', year: 'numeric' }).format(
    new Date(iso),
  );
}

export function formatDateFull(iso: string | Date, timeZone: string, locale = 'fr-FR'): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(iso));
}

export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h} heure${h > 1 ? 's' : ''}`;
  return `${h} h ${pad(m)}`;
}

export function formatPrice(amount: number, currency: string, locale = 'fr-FR'): string {
  const hasCents = Math.round(amount * 100) % 100 !== 0;
  // Dirham marocain : notation locale « 1 350 DH » plutôt que « 1 350,00 MAD ».
  if (currency.toUpperCase() === 'MAD') {
    const n = new Intl.NumberFormat(locale, { minimumFractionDigits: hasCents ? 2 : 0, maximumFractionDigits: 2 }).format(amount);
    return `${n} DH`;
  }
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function minutesBetween(start: string, end: string): number {
  return Math.round((new Date(end).getTime() - new Date(start).getTime()) / 60000);
}
