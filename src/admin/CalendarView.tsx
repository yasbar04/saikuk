import { useMemo, useState } from 'react';
import { CalendarPlus, ChevronLeft, ChevronRight, Copy, Download, Lock, RefreshCw, Trash2 } from 'lucide-react';
import { STATUS_LABELS } from '@shared/status';
import { addDays, formatDateFull, formatTime, isoWeekday, todayInTz, zonedDateString, zonedToUtc } from '@shared/time';
import type { AdminBooking, BlockedSlot, BookingStatus, OpeningHour } from '@shared/types';
import { Button } from '../components/ui';
import { api } from '../lib/api';
import { DAY_LABELS, DAY_SHORT, cn } from '../lib/utils';
import { navigate } from './AdminApp';
import { DataState, Input, Labeled, PageHeader, Panel, STATUS_STYLES, Switch, useAction, useLoad } from './kit';
import { loadAdminSettings, useAdminSettings } from './useAdminSettings';

interface CalendarData {
  bookings: AdminBooking[];
  blocked: BlockedSlot[];
  opening_hours: OpeningHour[];
}

const monthTitle = (d: string) => new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`));
const startOfWeek = (d: string) => addDays(d, 1 - isoWeekday(d));

export default function CalendarView() {
  const s = useAdminSettings();
  const tz = s?.timezone ?? 'Europe/Paris';
  const today = todayInTz(tz);
  const [view, setView] = useState<'month' | 'week'>(() => (window.innerWidth < 768 ? 'week' : 'month'));
  const [anchor, setAnchor] = useState(today);

  const range = useMemo(() => {
    if (view === 'week') {
      const from = startOfWeek(anchor);
      return { from, to: addDays(from, 6) };
    }
    const first = `${anchor.slice(0, 7)}-01`;
    const from = startOfWeek(first);
    return { from, to: addDays(from, 41) };
  }, [view, anchor]);

  const cal = useLoad<CalendarData>(`/api/admin/calendar?from=${range.from}&to=${range.to}`);
  const days = useMemo(() => Array.from({ length: view === 'week' ? 7 : 42 }, (_, i) => addDays(range.from, i)), [range, view]);

  const byDay = useMemo(() => {
    const map = new Map<string, { bookings: AdminBooking[]; blocked: BlockedSlot[] }>();
    for (const d of days) map.set(d, { bookings: [], blocked: [] });
    for (const b of cal.data?.bookings ?? []) map.get(zonedDateString(new Date(b.start_at), tz))?.bookings.push(b);
    for (const bl of cal.data?.blocked ?? []) {
      for (const d of days) {
        const dayStart = zonedToUtc(d, '00:00', tz);
        const dayEnd = zonedToUtc(addDays(d, 1), '00:00', tz);
        if (bl.start_at < dayEnd && bl.end_at > dayStart) map.get(d)?.blocked.push(bl);
      }
    }
    return map;
  }, [cal.data, days, tz]);

  const shift = (dir: number) => {
    if (view === 'week') setAnchor(addDays(anchor, dir * 7));
    else {
      const [y, m] = anchor.split('-').map(Number);
      const d = new Date(Date.UTC(y, m - 1 + dir, 1));
      setAnchor(d.toISOString().slice(0, 10));
    }
  };

  return (
    <div>
      <PageHeader title="Calendrier">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex border border-line">
            {(['month', 'week'] as const).map((v) => (
              <button key={v} type="button" onClick={() => setView(v)} className={cn('label px-3 py-2', view === v ? 'bg-bone text-ink' : 'text-mist')}>
                {v === 'month' ? 'Mois' : 'Semaine'}
              </button>
            ))}
          </div>
          <Button variant="outline" size="sm" onClick={() => shift(-1)} aria-label="Précédent">
            <ChevronLeft className="size-4" />
          </Button>
          <Button variant="outline" size="sm" onClick={() => setAnchor(today)}>
            Aujourd'hui
          </Button>
          <Button variant="outline" size="sm" onClick={() => shift(1)} aria-label="Suivant">
            <ChevronRight className="size-4" />
          </Button>
        </div>
      </PageHeader>

      <p className="display-tight mb-4 text-lg capitalize">
        {view === 'month' ? monthTitle(`${anchor.slice(0, 7)}-01`) : `Semaine du ${formatDateFull(`${range.from}T12:00:00Z`, 'UTC').replace(/^\w+ /, '')}`}
      </p>

      <Legend />
      <DataState loading={cal.loading && !cal.data} error={cal.error} onRetry={cal.reload} />

      {view === 'month' ? (
        <div className="grid grid-cols-7 gap-px border border-line bg-line">
          {[1, 2, 3, 4, 5, 6, 7].map((d) => (
            <div key={d} className="label bg-coal px-2 py-2 text-smoke">
              {DAY_SHORT[d]}
            </div>
          ))}
          {days.map((d) => {
            const info = byDay.get(d)!;
            const outside = d.slice(0, 7) !== anchor.slice(0, 7);
            const closed = cal.data?.opening_hours.find((h) => h.day_of_week === isoWeekday(d))?.is_closed;
            return (
              <button
                type="button"
                key={d}
                onClick={() => (setAnchor(d), setView('week'))}
                className={cn('flex min-h-[5.5rem] flex-col gap-1 p-1.5 text-left sm:min-h-[7.5rem] sm:p-2', outside ? 'bg-ink/60 text-smoke' : 'bg-ink', closed && !outside && 'bg-[repeating-linear-gradient(135deg,transparent_0_6px,rgba(255,255,255,0.025)_6px_12px)]')}
              >
                <span className={cn('tabular-nums text-xs', d === today && 'bg-accent px-1 text-ink')}>{Number(d.slice(8))}</span>
                {info.blocked.length > 0 && (
                  <span className="flex items-center gap-1 truncate bg-graphite px-1 py-0.5 text-[0.65rem] text-mist">
                    <Lock className="size-2.5 shrink-0" /> <span className="hidden sm:inline">{info.blocked[0].reason ?? 'Bloqué'}</span>
                  </span>
                )}
                {info.bookings.slice(0, 3).map((b) => (
                  <span key={b.id} className={cn('truncate border-l-2 px-1 py-0.5 text-[0.65rem]', STATUS_STYLES[b.status].block)}>
                    <span className="tabular-nums">{formatTime(b.start_at, tz)}</span> <span className="hidden sm:inline">{b.customer_name}</span>
                  </span>
                ))}
                {info.bookings.length > 3 && <span className="text-[0.65rem] text-smoke">+{info.bookings.length - 3}</span>}
              </button>
            );
          })}
        </div>
      ) : (
        <div className="divide-y divide-line border border-line">
          {days.map((d) => {
            const info = byDay.get(d)!;
            const oh = cal.data?.opening_hours.find((h) => h.day_of_week === isoWeekday(d));
            return (
              <div key={d} className="grid gap-3 p-3 sm:grid-cols-[11rem_1fr] sm:p-4">
                <div>
                  <p className={cn('text-sm first-letter:uppercase', d === today && 'text-accent')}>{formatDateFull(`${d}T12:00:00Z`, 'UTC').replace(/ \d{4}$/, '')}</p>
                  <p className="tabular-nums text-xs text-smoke">{oh?.is_closed ? 'Fermé' : oh ? `${oh.opening_time}–${oh.closing_time}` : ''}</p>
                </div>
                <div className="flex flex-col gap-1.5">
                  {info.blocked.map((bl) => (
                    <BlockedRow key={bl.id} block={bl} tz={tz} onDeleted={cal.reload} />
                  ))}
                  {info.bookings.map((b) => (
                    <button key={b.id} type="button" onClick={() => navigate('bookings', { booking: b.id })} className={cn('flex items-center justify-between gap-3 border-l-2 px-3 py-2 text-left text-sm', STATUS_STYLES[b.status].block)}>
                      <span>
                        <span className="tabular-nums">
                          {formatTime(b.start_at, tz)}–{formatTime(b.end_at, tz)}
                        </span>{' '}
                        {b.customer_name} <span className="text-smoke">· {b.service_name}</span>
                      </span>
                      <span className="label hidden text-[0.6rem] sm:inline">{STATUS_LABELS[b.status]}</span>
                    </button>
                  ))}
                  {info.bookings.length === 0 && info.blocked.length === 0 && <span className="text-xs text-smoke">—</span>}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="mt-8 grid gap-6 xl:grid-cols-2">
        <BlockForm tz={tz} defaultDate={anchor} onCreated={cal.reload} />
        <OpeningHoursEditor hours={cal.data?.opening_hours ?? null} onSaved={cal.reload} />
      </div>
      <div className="mt-6">
        <CalendarExport />
      </div>
    </div>
  );
}

function Legend() {
  return (
    <div className="mb-4 flex flex-wrap gap-3 text-xs text-mist">
      {(['pending', 'confirmed', 'completed', 'cancelled', 'expired'] as BookingStatus[]).map((s) => (
        <span key={s} className="inline-flex items-center gap-1.5">
          <span className={cn('h-3 w-1.5 border-l-2', STATUS_STYLES[s].block)} /> {STATUS_LABELS[s]}
        </span>
      ))}
      <span className="inline-flex items-center gap-1.5">
        <Lock className="size-3" /> Bloqué
      </span>
    </div>
  );
}

function BlockedRow({ block, tz, onDeleted }: { block: BlockedSlot; tz: string; onDeleted: () => void }) {
  const { busy, run } = useAction();
  return (
    <div className="flex items-center justify-between gap-3 bg-graphite px-3 py-2 text-sm text-mist">
      <span className="flex items-center gap-2">
        <Lock className="size-3.5" />
        {block.all_day ? 'Journée bloquée' : `${formatTime(block.start_at, tz)}–${formatTime(block.end_at, tz)}`}
        {block.reason && <span className="text-smoke">· {block.reason}</span>}
      </span>
      <button
        type="button"
        aria-label="Supprimer le blocage"
        disabled={busy === 'del'}
        onClick={async () => window.confirm('Supprimer ce blocage ?') && (await run('del', () => api(`/api/admin/blocked-slots/${block.id}`, { method: 'DELETE' }), 'Blocage supprimé')) && onDeleted()}
        className="text-smoke hover:text-danger"
      >
        <Trash2 className="size-4" />
      </button>
    </div>
  );
}

function BlockForm({ tz, defaultDate, onCreated }: { tz: string; defaultDate: string; onCreated: () => void }) {
  const [allDay, setAllDay] = useState(false);
  const [date, setDate] = useState(defaultDate);
  const [endDate, setEndDate] = useState(defaultDate);
  const [start, setStart] = useState('10:00');
  const [end, setEnd] = useState('12:00');
  const [reason, setReason] = useState('');
  const { busy, run } = useAction();

  async function submit(force = false) {
    const payload = allDay
      ? { start_at: zonedToUtc(date, '00:00', tz), end_at: zonedToUtc(addDays(endDate < date ? date : endDate, 1), '00:00', tz), all_day: true, reason, force }
      : { start_at: zonedToUtc(date, start, tz), end_at: zonedToUtc(date, end, tz), all_day: false, reason, force };
    try {
      await api('/api/admin/blocked-slots', { method: 'POST', json: payload });
      onCreated();
      setReason('');
      return true;
    } catch (e) {
      if ((e as { code?: string }).code === 'conflicts_with_booking' && !force) {
        if (window.confirm('Ce blocage chevauche une réservation active. Bloquer quand même ? (la réservation n’est pas annulée)')) return submit(true);
        return false;
      }
      throw e;
    }
  }

  return (
    <Panel title="Bloquer un créneau ou une période de fermeture">
      <form
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={async (e) => {
          e.preventDefault();
          await run('block', () => submit(), 'Blocage enregistré');
        }}
      >
        <div className="sm:col-span-2">
          <Switch checked={allDay} onChange={setAllDay} label="Journée(s) entière(s) / fermeture" />
        </div>
        <Labeled label={allDay ? 'Du' : 'Date'}>
          <Input type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
        </Labeled>
        {allDay ? (
          <Labeled label="Au (inclus)">
            <Input type="date" required value={endDate} min={date} onChange={(e) => setEndDate(e.target.value)} />
          </Labeled>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <Labeled label="Début">
              <Input type="time" step={900} required value={start} onChange={(e) => setStart(e.target.value)} />
            </Labeled>
            <Labeled label="Fin">
              <Input type="time" step={900} required value={end} onChange={(e) => setEnd(e.target.value)} />
            </Labeled>
          </div>
        )}
        <Labeled label="Motif (interne)" className="sm:col-span-2">
          <Input value={reason} maxLength={300} placeholder="Maintenance, congés, session privée…" onChange={(e) => setReason(e.target.value)} />
        </Labeled>
        <Button type="submit" loading={busy === 'block'} className="sm:col-span-2">
          <Lock className="size-4" /> Bloquer
        </Button>
      </form>
    </Panel>
  );
}

function OpeningHoursEditor({ hours, onSaved }: { hours: OpeningHour[] | null; onSaved: () => void }) {
  const [draft, setDraft] = useState<OpeningHour[] | null>(null);
  const { busy, run } = useAction();
  const rows = draft ?? hours;
  if (!rows) return null;
  const set = (day: number, patch: Partial<OpeningHour>) => setDraft(rows.map((h) => (h.day_of_week === day ? { ...h, ...patch } : h)));

  return (
    <Panel title="Horaires d'ouverture">
      <div className="space-y-2">
        {rows.map((h) => (
          <div key={h.day_of_week} className="grid grid-cols-[5.5rem_1fr_1fr_auto] items-center gap-2 text-sm">
            <span>{DAY_LABELS[h.day_of_week]}</span>
            <Input type="time" aria-label={`Ouverture ${DAY_LABELS[h.day_of_week]}`} value={h.opening_time} disabled={h.is_closed} onChange={(e) => set(h.day_of_week, { opening_time: e.target.value })} />
            <Input type="time" aria-label={`Fermeture ${DAY_LABELS[h.day_of_week]}`} value={h.closing_time} disabled={h.is_closed} onChange={(e) => set(h.day_of_week, { closing_time: e.target.value })} />
            <label className="flex items-center gap-1.5 text-xs text-mist">
              <input type="checkbox" checked={h.is_closed} onChange={(e) => set(h.day_of_week, { is_closed: e.target.checked })} /> Fermé
            </label>
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs text-smoke">Une heure de fermeture antérieure à l'ouverture signifie une fermeture après minuit.</p>
      <Button
        className="mt-4"
        size="sm"
        disabled={!draft}
        loading={busy === 'hours'}
        onClick={async () => {
          const r = await run('hours', () => api('/api/admin/opening-hours', { method: 'PUT', json: rows }), 'Horaires enregistrés');
          if (r) {
            setDraft(null);
            loadAdminSettings(true);
            onSaved();
          }
        }}
      >
        Enregistrer les horaires
      </Button>
    </Panel>
  );
}

// -----------------------------------------------------------------------------
// Export iCalendar : fichier .ics et abonnement par lien secret
// -----------------------------------------------------------------------------
function CalendarExport() {
  const feed = useLoad<{ url: string | null }>('/api/admin/calendar-feed');
  const { busy, run } = useAction();
  const url = feed.data?.url ?? null;
  const webcal = url?.replace(/^https?:/, 'webcal:');

  async function download() {
    await run('download', async () => {
      const body = await api<string>('/api/admin/calendar.ics');
      const blob = new Blob([body], { type: 'text/calendar;charset=utf-8' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = 'reservations.ics';
      link.click();
      URL.revokeObjectURL(link.href);
    });
  }

  return (
    <Panel title="Exporter vers un agenda (iCal)">
      <div className="grid gap-8 lg:grid-cols-2">
        <div>
          <h3 className="font-semibold">Fichier .ics</h3>
          <p className="mt-1 text-sm text-mist">
            Réservations en attente et confirmées, et créneaux bloqués, des 3 derniers mois aux 12 prochains. À importer dans Google Agenda, Apple Calendrier ou Outlook (copie figée).
          </p>
          <Button className="mt-4" size="sm" variant="outline" onClick={download} loading={busy === 'download'}>
            <Download className="size-4" /> Télécharger le fichier .ics
          </Button>
        </div>

        <div>
          <h3 className="font-semibold">Abonnement (mise à jour automatique)</h3>
          <p className="mt-1 text-sm text-mist">Votre agenda récupère les réservations tout seul, environ toutes les heures selon l’application.</p>
          <DataState loading={feed.loading && !feed.data} error={feed.error} onRetry={feed.reload} />
          {feed.data && !url && (
            <Button
              className="mt-4"
              size="sm"
              loading={busy === 'enable'}
              onClick={async () => (await run('enable', () => api<{ url: string }>('/api/admin/calendar-feed', { method: 'POST' }), 'Lien d’abonnement créé')) && feed.reload()}
            >
              <CalendarPlus className="size-4" /> Créer le lien d’abonnement
            </Button>
          )}
          {url && (
            <div className="mt-4 space-y-3">
              <div className="flex gap-2">
                <Input readOnly value={url} aria-label="Lien d’abonnement" onFocus={(e) => e.currentTarget.select()} className="font-normal" />
                <Button size="sm" variant="outline" className="h-[46px] shrink-0" onClick={() => run('copy', () => navigator.clipboard.writeText(url), 'Lien copié')} aria-label="Copier le lien">
                  <Copy className="size-4" />
                </Button>
              </div>
              <div className="flex flex-wrap gap-2">
                <a href={webcal} className="inline-flex h-10 items-center gap-2 rounded-full bg-bone px-4 text-sm font-semibold text-ink">
                  <CalendarPlus className="size-4" /> Ajouter à mon agenda
                </a>
                <a
                  href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal ?? '')}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-10 items-center rounded-full border border-line-strong px-4 text-sm font-semibold"
                >
                  Google Agenda
                </a>
              </div>
              <p className="text-xs text-warning">
                Ce lien donne accès aux noms et téléphones de vos clients : ne le partagez pas. En cas de doute, régénérez-le (l’ancien cesse de fonctionner).
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  loading={busy === 'regen'}
                  onClick={async () =>
                    window.confirm('Régénérer le lien ? Les agendas abonnés avec l’ancien lien ne recevront plus les réservations.') &&
                    (await run('regen', () => api('/api/admin/calendar-feed', { method: 'POST' }), 'Nouveau lien créé')) &&
                    feed.reload()
                  }
                >
                  <RefreshCw className="size-4" /> Régénérer le lien
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="px-3 text-danger"
                  loading={busy === 'disable'}
                  onClick={async () =>
                    window.confirm('Désactiver l’abonnement ?') && (await run('disable', () => api('/api/admin/calendar-feed', { method: 'DELETE' }), 'Abonnement désactivé')) && feed.reload()
                  }
                >
                  Désactiver
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </Panel>
  );
}
