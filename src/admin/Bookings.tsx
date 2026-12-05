import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, MessageCircle, Plus, RefreshCw, Search } from 'lucide-react';
import { ALL_STATUSES, STATUS_LABELS } from '@shared/status';
import { durationChoices } from '@shared/pricing';
import { formatDateFull, formatDuration, formatPrice, formatTime, todayInTz, zonedDateString, zonedToUtc } from '@shared/time';
import type { AdminBooking, BookingStatus, NotificationLog, Service } from '@shared/types';
import { Modal } from '../components/Modal';
import { Button } from '../components/ui';
import { api } from '../lib/api';
import { cn, formatPhone, whatsappLink } from '../lib/utils';
import { navigate, type AdminMe } from './AdminApp';
import { DataState, Input, Labeled, PageHeader, Select, StatusBadge, Textarea, useAction, useLoad } from './kit';
import { useAdminSettings } from './useAdminSettings';

interface ListResponse {
  items: AdminBooking[];
  total: number;
  page: number;
  page_size: number;
}

function useQueryParam(name: string): string | null {
  const [v, setV] = useState(() => new URLSearchParams(window.location.search).get(name));
  useEffect(() => {
    const on = () => setV(new URLSearchParams(window.location.search).get(name));
    window.addEventListener('popstate', on);
    return () => window.removeEventListener('popstate', on);
  }, [name]);
  return v;
}

export default function Bookings({ me }: { me: AdminMe }) {
  const s = useAdminSettings();
  const tz = s?.timezone ?? 'Europe/Paris';
  const initialStatus = new URLSearchParams(window.location.search).get('status') ?? '';
  const [status, setStatus] = useState(initialStatus);
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const selected = useQueryParam('booking');

  useEffect(() => {
    const t = window.setTimeout(() => setQuery(q), 300);
    return () => window.clearTimeout(t);
  }, [q]);
  useEffect(() => setPage(1), [status, query, from, to]);

  const params = new URLSearchParams({ page: String(page) });
  if (status) params.set('status', status);
  if (query) params.set('q', query);
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  const list = useLoad<ListResponse>(`/api/admin/bookings?${params}`);
  const pages = list.data ? Math.max(1, Math.ceil(list.data.total / list.data.page_size)) : 1;

  const close = () => navigate('bookings', status ? { status } : {});

  return (
    <div>
      <PageHeader title="Réservations">
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={list.reload} aria-label="Actualiser">
            <RefreshCw className="size-4" />
          </Button>
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus className="size-4" /> Ajouter
          </Button>
        </div>
      </PageHeader>

      <div className="grid gap-3 border border-line bg-coal/40 p-4 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr]">
        <Labeled label="Rechercher un client">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-smoke" />
            <Input className="pl-9" placeholder="Nom, téléphone, e-mail, référence…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        </Labeled>
        <Labeled label="Statut">
          <Select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Tous</option>
            {ALL_STATUSES.map((st) => (
              <option key={st} value={st}>
                {STATUS_LABELS[st]}
              </option>
            ))}
          </Select>
        </Labeled>
        <Labeled label="Du">
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </Labeled>
        <Labeled label="Au">
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </Labeled>
      </div>

      <div className="mt-4">
        <DataState loading={list.loading && !list.data} error={list.error} onRetry={list.reload} />
        {list.data && list.data.items.length === 0 && <p className="py-10 text-center text-sm text-smoke">Aucune réservation.</p>}
        {list.data && list.data.items.length > 0 && (
          <>
            {/* Tableau (ordinateur) */}
            <table className="hidden w-full border border-line text-sm md:table">
              <thead className="bg-coal/60 text-left">
                <tr className="label text-smoke">
                  <th className="px-4 py-3 font-medium">Date</th>
                  <th className="px-4 py-3 font-medium">Client</th>
                  <th className="px-4 py-3 font-medium">Prestation</th>
                  <th className="px-4 py-3 font-medium">Montant</th>
                  <th className="px-4 py-3 font-medium">Statut</th>
                  <th className="px-4 py-3 font-medium">WhatsApp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {list.data.items.map((b) => (
                  <tr key={b.id} className="cursor-pointer hover:bg-coal/60" onClick={() => navigate('bookings', { booking: b.id, ...(status ? { status } : {}) })}>
                    <td className="px-4 py-3 tabular-nums">
                      <span className="block first-letter:uppercase">{formatDateFull(b.start_at, tz)}</span>
                      <span className="text-smoke">
                        {formatTime(b.start_at, tz)}–{formatTime(b.end_at, tz)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <button type="button" className="text-left hover:text-accent">
                        {b.customer_name}
                      </button>
                      <span className="block text-xs text-smoke">{b.reference}</span>
                    </td>
                    <td className="px-4 py-3 text-mist">{b.service_name}</td>
                    <td className="px-4 py-3 tabular-nums">{b.quote_required ? 'Sur devis' : formatPrice(b.total_price, b.currency)}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={b.status} />
                    </td>
                    <td className="px-4 py-3">
                      <NotifDot status={b.owner_notification_status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {/* Liste (mobile) */}
            <ul className="divide-y divide-line border border-line md:hidden">
              {list.data.items.map((b) => (
                <li key={b.id}>
                  <button type="button" className="flex w-full flex-col gap-1 p-4 text-left" onClick={() => navigate('bookings', { booking: b.id })}>
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-medium">{b.customer_name}</span>
                      <StatusBadge status={b.status} />
                    </span>
                    <span className="text-sm text-mist first-letter:uppercase">
                      {formatDateFull(b.start_at, tz)} · {formatTime(b.start_at, tz)}–{formatTime(b.end_at, tz)}
                    </span>
                    <span className="flex justify-between text-xs text-smoke">
                      <span>
                        {b.service_name} · {b.reference}
                      </span>
                      <span className="tabular-nums text-bone">{b.quote_required ? 'Sur devis' : formatPrice(b.total_price, b.currency)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex items-center justify-between text-sm text-smoke">
              <span>
                {list.data.total} réservation{list.data.total > 1 ? 's' : ''}
              </span>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Page précédente">
                  <ChevronLeft className="size-4" />
                </Button>
                <span className="tabular-nums">
                  {page} / {pages}
                </span>
                <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage(page + 1)} aria-label="Page suivante">
                  <ChevronRight className="size-4" />
                </Button>
              </div>
            </div>
          </>
        )}
      </div>

      <BookingDetail id={selected} onClose={close} onChanged={list.reload} tz={tz} me={me} />
      <ManualBooking open={creating} onClose={() => setCreating(false)} tz={tz} onCreated={(b) => (setCreating(false), list.reload(), navigate('bookings', { booking: b.id }))} />
    </div>
  );
}

function NotifDot({ status }: { status?: string | null }) {
  if (!status) return <span className="text-smoke">—</span>;
  const color = status === 'failed' ? 'bg-danger' : status === 'simulated' ? 'bg-warning' : status === 'pending' || status === 'sending' ? 'bg-smoke' : 'bg-success';
  const label: Record<string, string> = { failed: 'Échec', simulated: 'Simulé', pending: 'En file', sending: 'Envoi…', sent: 'Envoyé', delivered: 'Remis', read: 'Lu' };
  return (
    <span className="inline-flex items-center gap-2 text-xs text-mist">
      <span className={cn('size-2 rounded-full', color)} /> {label[status] ?? status}
    </span>
  );
}

const NOTIF_TYPES: Record<string, string> = {
  owner_new_booking: 'Nouvelle demande → propriétaire',
  customer_confirmed: 'Confirmation → client',
  customer_rejected: 'Refus → client',
  owner_ack: 'Accusé de réception → propriétaire',
};

// -----------------------------------------------------------------------------
// Détail d'une réservation
// -----------------------------------------------------------------------------
function BookingDetail({ id, onClose, onChanged, tz }: { id: string | null; onClose: () => void; onChanged: () => void; tz: string; me: AdminMe }) {
  const detail = useLoad<AdminBooking>(id ? `/api/admin/bookings/${id}` : null);
  const { busy, run } = useAction();
  const [notes, setNotes] = useState('');
  const [rescheduling, setRescheduling] = useState(false);
  const b = detail.data && detail.data.id === id ? detail.data : null;

  useEffect(() => setNotes(b?.admin_notes ?? ''), [b?.id, b?.admin_notes]);

  async function act(action: string, extra: Record<string, unknown> = {}, success?: string) {
    if (!b) return;
    const r = await run(action, () => api<AdminBooking>(`/api/admin/bookings/${b.id}`, { method: 'PATCH', json: { action, ...extra } }), success);
    if (r) {
      detail.setData(r);
      onChanged();
    } else {
      detail.reload(); // ex. demande expirée entre-temps : afficher le statut à jour
      onChanged();
    }
  }

  async function confirm() {
    if (!b) return;
    if (b.status === 'expired') {
      if (!window.confirm('Cette demande a expiré. Confirmer quand même après vérification de la disponibilité ?')) return;
      return act('confirm', { allow_expired: true }, 'Réservation confirmée');
    }
    await act('confirm', {}, 'Réservation confirmée');
  }

  const wa = b?.phone ? whatsappLink(b.phone, `Bonjour ${b.customer_name}, au sujet de votre réservation ${b.reference} :`) : null;
  const can = (st: BookingStatus[]) => b && st.includes(b.status);

  return (
    <Modal open={Boolean(id)} onClose={onClose} title={b ? b.reference : 'Réservation'} variant="side">
      <div className="p-5 sm:p-6">
        <DataState loading={detail.loading && !b} error={detail.error} onRetry={detail.reload} />
        {b && (
          <div className="space-y-8">
            <div>
              <div className="flex items-center justify-between gap-3">
                <StatusBadge status={b.status} />
                <span className="text-xs text-smoke">{b.source === 'admin' ? 'Ajout manuel' : 'Site web'}</span>
              </div>
              <h3 className="display-tight mt-4 text-2xl uppercase">{b.customer_name}</h3>
              {b.artist_name && <p className="text-mist">« {b.artist_name} »</p>}
              <p className="mt-3 text-sm first-letter:uppercase">
                {formatDateFull(b.start_at, tz)} · {formatTime(b.start_at, tz)} – {formatTime(b.end_at, tz)}
              </p>
              {b.status === 'pending' && b.expires_at && <p className="mt-1 text-xs text-warning">Expire le {formatDateFull(b.expires_at, tz)} à {formatTime(b.expires_at, tz)}</p>}
            </div>

            <div className="flex flex-wrap gap-2">
              {can(['pending', 'expired']) && (
                <Button size="sm" onClick={confirm} loading={busy === 'confirm'}>
                  Accepter
                </Button>
              )}
              {can(['pending', 'expired']) && (
                <Button size="sm" variant="outline" onClick={() => window.confirm('Refuser cette demande ? Le créneau sera libéré.') && act('reject', {}, 'Demande refusée')} loading={busy === 'reject'}>
                  Refuser
                </Button>
              )}
              {can(['pending', 'confirmed']) && (
                <Button size="sm" variant="outline" onClick={() => setRescheduling(true)}>
                  Modifier le créneau
                </Button>
              )}
              {can(['confirmed']) && (
                <Button size="sm" variant="outline" onClick={() => act('complete', {}, 'Session terminée')} loading={busy === 'complete'}>
                  Terminée
                </Button>
              )}
              {can(['pending', 'confirmed']) && (
                <Button size="sm" variant="ghost" className="px-3 text-danger" onClick={() => window.confirm('Annuler cette réservation ? Le créneau sera libéré.') && act('cancel', {}, 'Réservation annulée')} loading={busy === 'cancel'}>
                  Annuler
                </Button>
              )}
            </div>

            <dl className="divide-y divide-line border-y border-line text-sm">
              {[
                ['Prestation', b.service_name],
                ['Durée', formatDuration(b.duration_minutes)],
                ['Ingénieur du son', b.with_engineer ? 'Oui' : 'Non'],
                ['Options', b.options?.length ? b.options.map((o) => `${o.option_name} (${formatPrice(o.price, b.currency)})`).join(', ') : 'Aucune'],
                ['Participants', String(b.participants)],
                ['Montant', b.quote_required ? 'Sur devis' : formatPrice(b.total_price, b.currency)],
                ['Téléphone', b.phone ? formatPhone(b.phone) : '—'],
                ['E-mail', b.email ?? '—'],
                ['Consentement WhatsApp', b.customer_whatsapp_consent ? 'Oui' : 'Non'],
                ['Projet', b.project_description ?? '—'],
              ].map(([k, v]) => (
                <div key={k} className="grid grid-cols-[9rem_1fr] gap-3 py-2.5">
                  <dt className="label pt-0.5 text-smoke">{k}</dt>
                  <dd className="whitespace-pre-line break-words">{v}</dd>
                </div>
              ))}
            </dl>

            <div className="flex flex-wrap gap-2">
              {wa && (
                <a href={wa} target="_blank" rel="noopener noreferrer" className="label inline-flex items-center gap-2 border border-line-strong px-3 py-2.5 text-bone hover:border-accent">
                  <MessageCircle className="size-4" /> Contacter sur WhatsApp
                </a>
              )}
              {b.phone && (
                <a href={`tel:${b.phone}`} className="label inline-flex items-center gap-2 border border-line-strong px-3 py-2.5 text-bone hover:border-accent">
                  Appeler
                </a>
              )}
            </div>

            <div>
              <Labeled label="Note interne (non visible par le client)">
                <Textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={5000} />
              </Labeled>
              <Button size="sm" variant="outline" className="mt-2" disabled={notes === (b.admin_notes ?? '')} loading={busy === 'notes'} onClick={() => act('notes', { admin_notes: notes }, 'Note enregistrée')}>
                Enregistrer la note
              </Button>
            </div>

            <Notifications items={b.notifications ?? []} tz={tz} onRetried={detail.reload} />

            <div>
              <h4 className="label mb-3 text-smoke">Historique</h4>
              <ol className="space-y-2 border-l border-line pl-4 text-sm">
                {(b.history ?? []).map((h, i) => (
                  <li key={i}>
                    <span className="tabular-nums text-xs text-smoke">
                      {zonedDateString(new Date(h.created_at), tz)} {formatTime(h.created_at, tz)}
                    </span>{' '}
                    {h.from_status && h.from_status !== h.to_status ? `${STATUS_LABELS[h.from_status]} → ` : ''}
                    {STATUS_LABELS[h.to_status]} <span className="text-smoke">({h.actor})</span>
                    {h.note && <span className="block text-xs text-mist">{h.note}</span>}
                  </li>
                ))}
              </ol>
            </div>
          </div>
        )}
      </div>
      {b && <Reschedule open={rescheduling} booking={b} tz={tz} onClose={() => setRescheduling(false)} onDone={(r) => (detail.setData(r), onChanged(), setRescheduling(false))} />}
    </Modal>
  );
}

function Notifications({ items, tz, onRetried }: { items: NotificationLog[]; tz: string; onRetried: () => void }) {
  const { busy, run } = useAction();
  if (items.length === 0) return null;
  return (
    <div>
      <h4 className="label mb-3 text-smoke">Notifications WhatsApp</h4>
      <ul className="divide-y divide-line border border-line text-sm">
        {items.map((n) => (
          <li key={n.id} className="flex flex-col gap-1 p-3">
            <span className="flex items-center justify-between gap-2">
              <span>{NOTIF_TYPES[n.notification_type] ?? n.notification_type}</span>
              <NotifDot status={n.status} />
            </span>
            <span className="tabular-nums text-xs text-smoke">
              {zonedDateString(new Date(n.updated_at), tz)} {formatTime(n.updated_at, tz)} · {n.attempts} tentative(s)
            </span>
            {n.error_message && <span className="text-xs text-danger">{n.error_code}: {n.error_message}</span>}
            {n.status === 'failed' && n.notification_type !== 'owner_ack' && (
              <Button size="sm" variant="outline" className="mt-1 self-start" loading={busy === n.id} onClick={async () => (await run(n.id, () => api('/api/admin/notifications/retry', { method: 'POST', json: { notification_id: n.id } }), 'Notification renvoyée')) && onRetried()}>
                <RefreshCw className="size-3.5" /> Renvoyer
              </Button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Formulaires
// -----------------------------------------------------------------------------
function useServices() {
  return useLoad<Service[]>('/api/admin/content/services');
}

function Reschedule({ open, booking, tz, onClose, onDone }: { open: boolean; booking: AdminBooking; tz: string; onClose: () => void; onDone: (b: AdminBooking) => void }) {
  const [date, setDate] = useState(zonedDateString(new Date(booking.start_at), tz));
  const [time, setTime] = useState(formatTime(booking.start_at, tz));
  const [duration, setDuration] = useState(booking.duration_minutes);
  const [recompute, setRecompute] = useState(true);
  const { busy, run } = useAction();
  return (
    <Modal open={open} onClose={onClose} title="Modifier le créneau" variant="compact">
      <form
        className="grid gap-4 p-5 sm:grid-cols-3 sm:p-6"
        onSubmit={async (e) => {
          e.preventDefault();
          const r = await run(
            'reschedule',
            () => api<AdminBooking>(`/api/admin/bookings/${booking.id}`, { method: 'PATCH', json: { action: 'reschedule', start_at: zonedToUtc(date, time, tz), duration_minutes: duration, recompute_price: recompute } }),
            'Créneau modifié',
          );
          if (r) onDone(r);
        }}
      >
        <Labeled label="Date">
          <Input type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
        </Labeled>
        <Labeled label="Début">
          <Input type="time" step={900} required value={time} onChange={(e) => setTime(e.target.value)} />
        </Labeled>
        <Labeled label="Durée (min)">
          <Input type="number" min={15} step={15} max={1440} required value={duration} onChange={(e) => setDuration(Number(e.target.value))} />
        </Labeled>
        <label className="flex items-center gap-2 text-sm text-mist sm:col-span-3">
          <input type="checkbox" checked={recompute} onChange={(e) => setRecompute(e.target.checked)} /> Recalculer le prix selon le tarif actuel
        </label>
        <p className="text-xs text-smoke sm:col-span-3">Les conflits avec d'autres réservations et les créneaux bloqués sont vérifiés par la base de données.</p>
        <Button type="submit" loading={busy === 'reschedule'} className="sm:col-span-3">
          Enregistrer
        </Button>
      </form>
    </Modal>
  );
}

function ManualBooking({ open, onClose, tz, onCreated }: { open: boolean; onClose: () => void; tz: string; onCreated: (b: AdminBooking) => void }) {
  const services = useServices();
  const s = useAdminSettings();
  const { busy, run } = useAction();
  const [f, setF] = useState({ service_id: '', date: todayInTz(tz), time: '14:00', duration: 120, customer_name: '', phone: '', email: '', artist_name: '', participants: 1, with_engineer: false, admin_notes: '', status: 'confirmed', total: '' });
  const service = services.data?.find((x) => x.id === f.service_id);
  const durations = useMemo(() => (service ? durationChoices(service.min_duration, service.max_duration, s?.booking.duration_step_minutes ?? 30) : []), [service, s]);
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }));

  return (
    <Modal open={open} onClose={onClose} title="Ajouter une réservation" variant="compact">
      <form
        className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6"
        onSubmit={async (e) => {
          e.preventDefault();
          const r = await run(
            'create',
            () =>
              api<AdminBooking>('/api/admin/bookings', {
                method: 'POST',
                json: {
                  service_id: f.service_id,
                  start_at: zonedToUtc(f.date, f.time, tz),
                  duration_minutes: f.duration,
                  with_engineer: f.with_engineer,
                  customer_name: f.customer_name,
                  phone: f.phone,
                  email: f.email,
                  artist_name: f.artist_name,
                  participants: f.participants,
                  admin_notes: f.admin_notes,
                  status: f.status,
                  total_override: f.total === '' ? null : Number(f.total),
                },
              }),
            'Réservation ajoutée',
          );
          if (r) onCreated(r);
        }}
      >
        <Labeled label="Prestation" className="sm:col-span-2">
          <Select required value={f.service_id} onChange={(e) => {
            const sv = services.data?.find((x) => x.id === e.target.value);
            set({ service_id: e.target.value, duration: sv?.min_duration ?? 60 });
          }}>
            <option value="">Choisir…</option>
            {services.data?.map((sv) => (
              <option key={sv.id} value={sv.id}>
                {sv.name}
                {!sv.is_active ? ' (désactivée)' : ''}
              </option>
            ))}
          </Select>
        </Labeled>
        <Labeled label="Date">
          <Input type="date" required value={f.date} onChange={(e) => set({ date: e.target.value })} />
        </Labeled>
        <Labeled label="Heure de début">
          <Input type="time" step={900} required value={f.time} onChange={(e) => set({ time: e.target.value })} />
        </Labeled>
        <Labeled label="Durée">
          <Select value={f.duration} onChange={(e) => set({ duration: Number(e.target.value) })}>
            {(durations.length ? durations : [f.duration]).map((d) => (
              <option key={d} value={d}>
                {formatDuration(d)}
              </option>
            ))}
          </Select>
        </Labeled>
        <Labeled label="Statut">
          <Select value={f.status} onChange={(e) => set({ status: e.target.value })}>
            <option value="confirmed">Confirmée</option>
            <option value="pending">En attente</option>
          </Select>
        </Labeled>
        <Labeled label="Nom du client">
          <Input required minLength={2} value={f.customer_name} onChange={(e) => set({ customer_name: e.target.value })} />
        </Labeled>
        <Labeled label="Téléphone international" hint="+33…">
          <Input required type="tel" placeholder="+33612345678" value={f.phone} onChange={(e) => set({ phone: e.target.value })} />
        </Labeled>
        <Labeled label="E-mail" hint="Facultatif">
          <Input type="email" value={f.email} onChange={(e) => set({ email: e.target.value })} />
        </Labeled>
        <Labeled label="Nom d'artiste" hint="Facultatif">
          <Input value={f.artist_name} onChange={(e) => set({ artist_name: e.target.value })} />
        </Labeled>
        <Labeled label="Participants">
          <Input type="number" min={1} max={100} value={f.participants} onChange={(e) => set({ participants: Number(e.target.value) })} />
        </Labeled>
        <Labeled label="Montant" hint="Vide = tarif calculé">
          <Input type="number" min={0} step="0.01" value={f.total} onChange={(e) => set({ total: e.target.value })} />
        </Labeled>
        {service?.engineer_mode === 'optional' && (
          <label className="flex items-center gap-2 text-sm text-mist sm:col-span-2">
            <input type="checkbox" checked={f.with_engineer} onChange={(e) => set({ with_engineer: e.target.checked })} /> Avec ingénieur du son
          </label>
        )}
        <Labeled label="Note interne" className="sm:col-span-2">
          <Textarea rows={2} value={f.admin_notes} onChange={(e) => set({ admin_notes: e.target.value })} />
        </Labeled>
        <p className="text-xs text-smoke sm:col-span-2">Les horaires d'ouverture ne s'appliquent pas aux ajouts manuels ; les chevauchements et créneaux bloqués restent interdits.</p>
        <Button type="submit" loading={busy === 'create'} className="sm:col-span-2">
          Ajouter la réservation
        </Button>
      </form>
    </Modal>
  );
}
