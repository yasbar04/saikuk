import type { OpeningHour } from '@shared/types';
import { isoWeekday, todayInTz, zonedParts } from '@shared/time';

/** Statut d'ouverture en temps réel, calculé dans le fuseau du studio. */
export function openingStatus(hours: OpeningHour[], timeZone: string, now = new Date()) {
  const today = todayInTz(timeZone, now);
  const dow = isoWeekday(today);
  const p = zonedParts(now, timeZone);
  const minutes = p.hour * 60 + p.minute;
  const toMin = (t: string) => {
    const [h, m] = t.split(':').map(Number);
    return h * 60 + m;
  };
  const todayHours = hours.find((h) => h.day_of_week === dow);
  const yesterday = hours.find((h) => h.day_of_week === (dow === 1 ? 7 : dow - 1));

  // Ouverture de la veille se prolongeant après minuit
  if (yesterday && !yesterday.is_closed && toMin(yesterday.closing_time) <= toMin(yesterday.opening_time) && minutes < toMin(yesterday.closing_time)) {
    return { open: true, today: todayHours, label: `Ouvert jusqu'à ${yesterday.closing_time}` };
  }
  if (!todayHours || todayHours.is_closed) return { open: false, today: todayHours, label: "Fermé aujourd'hui, réservez en ligne" };
  const o = toMin(todayHours.opening_time);
  let c = toMin(todayHours.closing_time);
  if (c <= o) c += 24 * 60;
  if (minutes >= o && minutes < c) return { open: true, today: todayHours, label: `Ouvert jusqu'à ${todayHours.closing_time}` };
  if (minutes < o) return { open: false, today: todayHours, label: `Ouvre aujourd'hui à ${todayHours.opening_time}` };
  return { open: false, today: todayHours, label: 'Fermé, réservez pour un autre jour' };
}
