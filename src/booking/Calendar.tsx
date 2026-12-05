import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { addDays, isoWeekday, todayInTz } from '@shared/time';
import type { DayAvailability } from '@shared/types';
import { api } from '../lib/api';
import { cn } from '../lib/utils';
import { Spinner } from '../components/ui';

interface Props {
  serviceId: string;
  duration: number;
  timezone: string;
  maxDaysAhead: number;
  value: string | null;
  onChange: (date: string) => void;
}

const WEEKDAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const monthLabel = (ym: string) =>
  new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${ym}-01T12:00:00Z`));

function monthStart(date: string) {
  return `${date.slice(0, 7)}-01`;
}
function shiftMonth(ym: string, delta: number) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}
function daysInMonth(ym: string) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

const cache = new Map<string, Record<string, number>>();
export const clearAvailabilityCache = () => cache.clear();

/** Calendrier mensuel : dates passées, fermées ou complètes désactivées. */
export function Calendar({ serviceId, duration, timezone, maxDaysAhead, value, onChange }: Props) {
  const today = todayInTz(timezone);
  const lastDay = addDays(today, maxDaysAhead);
  const [month, setMonth] = useState(() => (value ?? today).slice(0, 7));
  const key = `${serviceId}|${duration}|${month}`;
  const [availability, setAvailability] = useState<Record<string, number> | null>(() => cache.get(key) ?? null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const cached = cache.get(key);
    if (cached) {
      setAvailability(cached);
      return;
    }
    setAvailability(null);
    setError(null);
    const from = monthStart(`${month}-01`) < today ? today : `${month}-01`;
    const to = `${month}-${String(daysInMonth(month)).padStart(2, '0')}`;
    if (from > to || from > lastDay) {
      setAvailability({});
      return;
    }
    let cancelled = false;
    api<{ days: DayAvailability[] }>(
      `/api/availability/days?service_id=${serviceId}&from=${from}&to=${to < lastDay ? to : lastDay}&duration=${duration}`,
    )
      .then(({ days }) => {
        const map = Object.fromEntries(days.map((d) => [d.date, d.slots]));
        cache.set(key, map);
        if (!cancelled) setAvailability(map);
      })
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [key, month, serviceId, duration, today, lastDay]);

  const cells = useMemo(() => {
    const first = `${month}-01`;
    const offset = isoWeekday(first) - 1;
    const total = daysInMonth(month);
    return [...Array(offset).fill(null), ...Array.from({ length: total }, (_, i) => addDays(first, i))] as (string | null)[];
  }, [month]);

  const canPrev = month > today.slice(0, 7);
  const canNext = shiftMonth(month, 1) <= lastDay.slice(0, 7);

  return (
    <div>
      <div className="flex items-center justify-between">
        <p className="text-[1.0625rem] font-semibold capitalize" aria-live="polite">
          {monthLabel(month)}
        </p>
        <div className="flex gap-1">
          <button type="button" disabled={!canPrev} onClick={() => setMonth(shiftMonth(month, -1))} className="inline-flex size-11 items-center justify-center rounded-full bg-white/[0.06] text-bone transition-colors hover:bg-white/[0.1] disabled:opacity-30" aria-label="Mois précédent">
            <ChevronLeft className="size-4" />
          </button>
          <button type="button" disabled={!canNext} onClick={() => setMonth(shiftMonth(month, 1))} className="inline-flex size-11 items-center justify-center rounded-full bg-white/[0.06] text-bone transition-colors hover:bg-white/[0.1] disabled:opacity-30" aria-label="Mois suivant">
            <ChevronRight className="size-4" />
          </button>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-7 gap-1 text-center" role="grid" aria-label="Choisir une date">
        {WEEKDAYS.map((d, i) => (
          <div key={i} className="pb-2 text-xs font-medium text-smoke" role="columnheader">
            {d}
          </div>
        ))}
        {cells.map((date, i) => {
          if (!date) return <div key={`e${i}`} />;
          const slots = availability?.[date] ?? 0;
          const disabled = date < today || date > lastDay || !availability || slots === 0;
          const selected = value === date;
          return (
            <button
              key={date}
              type="button"
              role="gridcell"
              disabled={disabled}
              aria-selected={selected}
              aria-label={`${new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`))}${disabled ? ', indisponible' : `, ${slots} créneaux`}`}
              onClick={() => onChange(date)}
              className={cn(
                'relative mx-auto flex aspect-square w-full max-w-12 flex-col items-center justify-center rounded-full text-base font-medium tabular-nums transition-colors duration-200',
                selected && 'bg-accent font-semibold text-ink',
                !selected && !disabled && 'text-bone hover:bg-white/[0.08]',
                disabled && 'text-smoke/50',
                date === today && !selected && 'ring-1 ring-inset ring-line-strong',
              )}
            >
              {Number(date.slice(8))}
              {!disabled && !selected && <span className="absolute bottom-1 size-1 rounded-full bg-accent" aria-hidden />}
            </button>
          );
        })}
      </div>
      <div className="mt-3 flex min-h-6 items-center gap-2 text-xs text-smoke">
        {!availability && !error && <Spinner className="size-4" />}
        {error && <span className="text-danger">{error}</span>}
        {availability && <span>Un point signale des créneaux libres.</span>}
      </div>
    </div>
  );
}
