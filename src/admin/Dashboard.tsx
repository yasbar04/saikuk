import { AlertTriangle, ArrowRight } from 'lucide-react';
import { formatDateFull, formatPrice, formatTime } from '@shared/time';
import type { AdminBooking } from '@shared/types';
import { useAdminSettings } from './useAdminSettings';
import { navigate, type AdminMe } from './AdminApp';
import { DataState, PageHeader, Panel, StatusBadge, useLoad } from './kit';

interface DashboardData {
  today: number;
  week: number;
  pending: number;
  confirmed_upcoming: number;
  forecast: number;
  failed_notifications: number;
  today_bookings: AdminBooking[];
  upcoming: AdminBooking[];
}

export default function Dashboard({ me }: { me: AdminMe }) {
  const { data, error, loading, reload } = useLoad<DashboardData>('/api/admin/dashboard');
  const s = useAdminSettings();
  const tz = s?.timezone ?? 'Europe/Paris';
  const currency = s?.currency ?? 'EUR';

  return (
    <div>
      <PageHeader title="Tableau de bord" />
      {!me.whatsapp.live && (
        <p className="mb-6 flex items-start gap-2 border-l-2 border-warning bg-warning/5 px-4 py-3 text-sm text-mist">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
          WhatsApp est en mode simulation : les demandes sont enregistrées et visibles ici, mais aucun message n'est envoyé. Voir docs/WHATSAPP.md.
        </p>
      )}
      <DataState loading={loading && !data} error={error} onRetry={reload} />
      {data && (
        <>
          <div className="grid grid-cols-2 gap-px border border-line bg-line lg:grid-cols-5">
            <Stat label="Aujourd'hui" value={data.today} />
            <Stat label="7 prochains jours" value={data.week} />
            <Stat label="En attente" value={data.pending} accent={data.pending > 0} onClick={() => navigate('bookings', { status: 'pending' })} />
            <Stat label="Confirmées à venir" value={data.confirmed_upcoming} onClick={() => navigate('bookings', { status: 'confirmed' })} />
            <Stat label="Prévisionnel confirmé" value={formatPrice(data.forecast, currency)} className="col-span-2 lg:col-span-1" />
          </div>
          {data.failed_notifications > 0 && (
            <button type="button" onClick={() => navigate('bookings')} className="mt-4 flex w-full items-center gap-2 border border-danger/40 bg-danger/10 px-4 py-3 text-left text-sm">
              <AlertTriangle className="size-4 text-danger" />
              {data.failed_notifications} notification(s) WhatsApp en échec — ouvrez la réservation concernée pour la renvoyer.
            </button>
          )}
          <div className="mt-6 grid gap-6 xl:grid-cols-2">
            <Panel title="Sessions du jour">
              <BookingList items={data.today_bookings} tz={tz} empty="Aucune session aujourd'hui." />
            </Panel>
            <Panel title="Prochaines sessions" actions={<button type="button" className="label inline-flex items-center gap-1 text-accent" onClick={() => navigate('bookings')}>Tout voir <ArrowRight className="size-3" /></button>}>
              <BookingList items={data.upcoming} tz={tz} empty="Aucune session à venir." showDate />
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}

function Stat({ label, value, accent, onClick, className }: { label: string; value: number | string; accent?: boolean; onClick?: () => void; className?: string }) {
  const Comp = onClick ? 'button' : 'div';
  return (
    <Comp type={onClick ? 'button' : undefined} onClick={onClick} className={`bg-ink p-4 text-left sm:p-5 ${onClick ? 'transition-colors hover:bg-coal' : ''} ${className ?? ''}`}>
      <p className="label text-smoke">{label}</p>
      <p className={`display-tight mt-3 text-3xl ${accent ? 'text-accent' : ''}`}>{value}</p>
    </Comp>
  );
}

export function BookingList({ items, tz, empty, showDate }: { items: AdminBooking[]; tz: string; empty: string; showDate?: boolean }) {
  if (items.length === 0) return <p className="text-sm text-smoke">{empty}</p>;
  return (
    <ul className="divide-y divide-line">
      {items.map((b) => (
        <li key={b.id}>
          <button type="button" onClick={() => navigate('bookings', { booking: b.id })} className="flex w-full items-center gap-4 py-3 text-left hover:bg-coal/60">
            <span className="w-24 shrink-0 tabular-nums text-sm">
              {showDate && <span className="block text-xs text-smoke first-letter:uppercase">{formatDateFull(b.start_at, tz).replace(/ \d{4}$/, '')}</span>}
              {formatTime(b.start_at, tz)}–{formatTime(b.end_at, tz)}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm">{b.customer_name}{b.artist_name ? ` · ${b.artist_name}` : ''}</span>
              <span className="block truncate text-xs text-smoke">{b.service_name}</span>
            </span>
            <StatusBadge status={b.status} />
          </button>
        </li>
      ))}
    </ul>
  );
}
