import { useEffect, useState, type ReactNode } from 'react';
import { Check, ChevronDown, Minus, Plus } from 'lucide-react';
import { durationChoices, type PriceBreakdown } from '@shared/pricing';
import { ON_REQUEST_LABEL, serviceRates, totalLabel } from '@shared/offer';
import { formatDateFull, formatDuration, formatPrice, formatTime } from '@shared/time';
import type { Service, SiteSettings, Slot } from '@shared/types';
import { api } from '../lib/api';
import { cn, formatPhone } from '../lib/utils';
import { DemoBadge, Spinner } from '../components/ui';
import { Calendar } from './Calendar';
import { COUNTRY_CODES, toE164, type Draft, type FieldErrors } from './types';

type Update = (patch: Partial<Draft>) => void;

export function StepTitle({ index, title, children }: { index: number; title: string; children?: ReactNode }) {
  return (
    <div className="mb-8">
      <p className="text-sm font-medium text-accent">Étape {index} sur 4</p>
      <h3 className="display mt-2 text-[2rem] sm:text-[2.5rem]">{title}</h3>
      {children && <p className="mt-2 max-w-xl text-sm text-mist">{children}</p>}
    </div>
  );
}

// -----------------------------------------------------------------------------
// Étape 1 — Prestation
// -----------------------------------------------------------------------------
export function StepService({
  services,
  settings,
  draft,
  update,
  price,
}: {
  services: Service[];
  settings: SiteSettings;
  draft: Draft;
  update: Update;
  price: PriceBreakdown | null;
}) {
  const service = services.find((s) => s.id === draft.serviceId) ?? null;
  const durations = service
    ? durationChoices(service.min_duration, service.max_duration, settings.booking.duration_step_minutes, settings.booking.max_duration_minutes)
    : [];
  const money = (n: number) => formatPrice(n, settings.currency, settings.locale);
  // null = automatique : liste repliée dès qu'une prestation est choisie (y compris présélectionnée).
  const [expandedChoice, setExpanded] = useState<boolean | null>(null);
  const expanded = expandedChoice ?? !draft.serviceId;
  const shown = expanded || !service ? services : [service];

  return (
    <div>
      <StepTitle index={1} title="Votre prestation" />
      <fieldset>
        <legend className="sr-only">Prestation</legend>
        <div className="grid gap-2 sm:grid-cols-2" role="radiogroup">
          {shown.map((s) => {
            const selected = s.id === draft.serviceId;
            return (
              <button
                key={s.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => {
                  if (!expanded) return setExpanded(true);
                  setExpanded(false);
                  update({
                    serviceId: s.id,
                    duration: s.min_duration,
                    optionIds: [],
                    withEngineer: s.engineer_mode === 'included',
                    date: draft.serviceId === s.id ? draft.date : null,
                    slot: null,
                  });
                }}
                className={cn(
                  'flex items-center justify-between gap-4 rounded-2xl border p-4 text-left transition-colors duration-200 sm:p-5',
                  selected ? 'border-accent bg-accent/10' : 'border-transparent bg-white/[0.04] hover:bg-white/[0.07]',
                )}
              >
                <span>
                  <span className="flex items-center gap-2 text-[1.0625rem] font-semibold">
                    {s.name}
                    {s.is_demo && <DemoBadge className="py-0.5" />}
                  </span>
                  <span className="mt-1 block text-sm text-mist">
                    {s.pricing_type === 'quote' ? ON_REQUEST_LABEL : `${money(s.price)} ${s.pricing_type === 'hourly' ? 'de l’heure' : 'le forfait'}`}, dès {formatDuration(s.min_duration)}
                  </span>
                </span>
                <span className={cn('flex size-6 shrink-0 items-center justify-center rounded-full border-2', selected ? 'border-accent bg-accent text-ink' : 'border-line-strong')} aria-hidden>
                  {selected && <Check className="size-3.5" strokeWidth={3} />}
                </span>
              </button>
            );
          })}
        </div>
        {!expanded && service && (
          <button type="button" onClick={() => setExpanded(true)} className="mt-3 text-sm font-semibold text-bone underline decoration-line-strong underline-offset-4 hover:decoration-accent">
            Changer de prestation
          </button>
        )}
      </fieldset>

      {service && (
        <>
          <fieldset className="mt-10">
            <legend className="mb-3 text-[1.0625rem] font-semibold">Durée de la session</legend>
            <div className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap">
              {durations.map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={draft.duration === d}
                  onClick={() => update({ duration: d, slot: null })}
                  className={cn(
                    'h-11 min-w-[5.5rem] rounded-full px-4 text-sm font-semibold tabular-nums transition-colors',
                    draft.duration === d ? 'bg-accent text-ink' : 'bg-white/[0.06] text-bone hover:bg-white/[0.1]',
                  )}
                >
                  {formatDuration(d)}
                </button>
              ))}
            </div>
          </fieldset>

          {service.engineer_mode !== 'none' && (
            <fieldset className="mt-10">
              <legend className="mb-3 text-[1.0625rem] font-semibold">Ingénieur du son</legend>
              {service.engineer_mode === 'included' ? (
                <p className="flex items-center gap-2 text-sm text-mist">
                  <Check className="size-4 text-accent" /> Inclus dans cette prestation
                </p>
              ) : service.engineer_replaces_price ? (
                <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Ingénieur du son">
                  {[
                    { value: false, title: 'Sans ingénieur', detail: serviceRates({ ...service, engineer_mode: 'none' }, settings.currency, settings.locale) },
                    { value: true, title: 'Avec ingénieur du son', detail: null },
                  ].map((o) => {
                    const selected = draft.withEngineer === o.value;
                    return (
                      <button
                        key={String(o.value)}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => update({ withEngineer: o.value })}
                        className={cn(
                          'flex items-start justify-between gap-3 rounded-2xl border p-4 text-left transition-colors',
                          selected ? 'border-accent bg-accent/10' : 'border-transparent bg-white/[0.04] hover:bg-white/[0.07]',
                        )}
                      >
                        <span>
                          <span className="block font-semibold">{o.title}</span>
                          <span className="mt-1 block text-sm text-mist">
                            {o.detail
                              ? [`${o.detail.main} / h`, ...o.detail.details.filter((d) => !d.startsWith('Avec'))].join(' · ').replace(', sur toute la session', '')
                              : `${money(service.engineer_hourly_price)} / h au total, location comprise`}
                          </span>
                        </span>
                        <span className={cn('mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border-2', selected ? 'border-accent bg-accent text-ink' : 'border-line-strong')} aria-hidden>
                          {selected && <Check className="size-3" strokeWidth={3} />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <Toggle
                  checked={draft.withEngineer}
                  onChange={(v) => update({ withEngineer: v })}
                  label="Présence d'un ingénieur du son"
                  hint={`+ ${money(service.engineer_hourly_price)} / heure`}
                />
              )}
            </fieldset>
          )}

          {service.options.length > 0 && (
            <fieldset className="mt-10">
              <legend className="mb-3 text-[1.0625rem] font-semibold">Options</legend>
              <div className="flex flex-col gap-2">
                {service.options.map((o) => (
                  <Toggle
                    key={o.id}
                    boxed
                    checked={draft.optionIds.includes(o.id)}
                    onChange={(v) => update({ optionIds: v ? [...draft.optionIds, o.id] : draft.optionIds.filter((x) => x !== o.id) })}
                    label={o.name}
                    description={o.description}
                    hint={`+ ${money(o.price)}${o.pricing_type === 'hourly' ? ' / heure' : ''}`}
                  />
                ))}
              </div>
            </fieldset>
          )}

          {price && (
            <div className="mt-10 border-t border-line pt-6">
              <p className="flex items-baseline justify-between gap-4">
                <span className="text-mist">Total estimé</span>
                <span className="display-tight text-3xl">{totalLabel(price.total, settings.currency, settings.locale)}</span>
              </p>
              <p className="mt-1 text-right text-sm text-smoke">{priceDetail(price, draft.duration, money)}</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Toggle({
  checked,
  onChange,
  label,
  description,
  hint,
  boxed,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  description?: string;
  hint?: string;
  boxed?: boolean;
}) {
  return (
    <label className={cn('relative flex cursor-pointer items-center justify-between gap-4', boxed && 'rounded-2xl bg-white/[0.04] p-4 hover:bg-white/[0.07]')}>
      <span className="flex items-start gap-3">
        <input type="checkbox" className="peer sr-only top-0 left-0" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span
          className={cn(
            'mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border-2 transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-accent',
            checked ? 'border-accent bg-accent text-ink' : 'border-line-strong',
          )}
          aria-hidden
        >
          {checked && <Check className="size-3.5" />}
        </span>
        <span>
          <span className="text-[0.95rem]">{label}</span>
          {description && <span className="block text-sm text-smoke">{description}</span>}
        </span>
      </span>
      {hint && <span className="shrink-0 tabular-nums text-sm text-mist">{hint}</span>}
    </label>
  );
}

// -----------------------------------------------------------------------------
// Étape 2 — Date et horaire
// -----------------------------------------------------------------------------
export function StepDate({ settings, draft, update, refreshKey }: { settings: SiteSettings; draft: Draft; update: Update; refreshKey: number }) {
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const tz = settings.timezone;

  useEffect(() => {
    if (!draft.serviceId || !draft.date) return;
    let cancelled = false;
    setSlots(null);
    setError(null);
    api<{ slots: Slot[] }>(`/api/availability?service_id=${draft.serviceId}&date=${draft.date}&duration=${draft.duration}`)
      .then((r) => !cancelled && setSlots(r.slots))
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [draft.serviceId, draft.date, draft.duration, refreshKey]);

  if (!draft.serviceId) return null;

  return (
    <div>
      <StepTitle index={2} title="Date et horaire">
        Heures affichées à l'heure du studio ({tz.replace('_', ' ')}). Session de {formatDuration(draft.duration)}.
      </StepTitle>
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Calendar
          serviceId={draft.serviceId}
          duration={draft.duration}
          timezone={tz}
          maxDaysAhead={settings.booking.max_days_ahead}
          value={draft.date}
          onChange={(date) => update({ date, slot: null })}
          key={refreshKey}
        />
        <div>
          <p className="mb-4 text-[1.0625rem] font-semibold first-letter:uppercase">{draft.date ? formatDateFull(`${draft.date}T12:00:00Z`, 'UTC') : 'Choisissez une date'}</p>
          {draft.date && !slots && !error && <Spinner />}
          {error && <p className="text-sm text-danger">{error}</p>}
          {slots && slots.length === 0 && <p className="text-sm text-mist">Plus aucun créneau disponible ce jour-là.</p>}
          {slots && slots.length > 0 && (
            <div className="grid grid-cols-3 gap-1.5 xs:grid-cols-4 lg:grid-cols-3 xl:grid-cols-4" role="radiogroup" aria-label="Heure de début">
              {slots.map((s) => {
                const selected = draft.slot?.start === s.start;
                return (
                  <button
                    key={s.start}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => update({ slot: s })}
                    className={cn(
                      'flex flex-col items-center rounded-2xl py-3 tabular-nums transition-colors',
                      selected ? 'bg-accent text-ink' : 'bg-white/[0.05] text-bone hover:bg-white/[0.09]',
                    )}
                  >
                    <span className="text-base font-semibold">{formatTime(s.start, tz)}</span>
                    <span className={cn('text-xs', selected ? 'text-ink/70' : 'text-smoke')}>fin {formatTime(s.end, tz)}</span>
                  </button>
                );
              })}
            </div>
          )}
          {draft.slot && (
            <p className="mt-6 rounded-2xl bg-accent/10 px-4 py-3 text-sm text-mist">
              Début <strong className="text-bone">{formatTime(draft.slot.start, tz)}</strong> · fin{' '}
              <strong className="text-bone">{formatTime(draft.slot.end, tz)}</strong>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Étape 3 — Coordonnées
// -----------------------------------------------------------------------------
export function StepDetails({
  settings,
  draft,
  update,
  errors,
  onOpenTerms,
}: {
  settings: SiteSettings;
  draft: Draft;
  update: Update;
  errors: FieldErrors;
  onOpenTerms: () => void;
}) {
  const max = settings.booking.max_participants;
  return (
    <div>
      <StepTitle index={3} title="Vos coordonnées">
        Aucun compte n'est nécessaire. Ces informations servent uniquement à traiter votre demande.
      </StepTitle>
      <div className="grid gap-6 sm:grid-cols-2">
        <Field label="Prénom et nom" error={errors.name} required className="sm:col-span-2">
          {(id, describedBy) => (
            <input id={id} aria-describedby={describedBy} aria-invalid={!!errors.name} className="field" autoComplete="name" value={draft.name} onChange={(e) => update({ name: e.target.value })} data-autofocus />
          )}
        </Field>
        <Field label="Téléphone (WhatsApp de préférence)" error={errors.phone} required className="sm:col-span-2">
          {(id, describedBy) => (
            <div className="flex">
              <span className="field relative mr-2 flex w-[5.75rem] shrink-0 items-center justify-between gap-1 px-3.5 tabular-nums">
                {draft.phoneCode}
                <ChevronDown className="size-4 text-mist" aria-hidden />
                <select
                  aria-label="Indicatif du pays"
                  className="absolute inset-0 cursor-pointer opacity-0"
                  value={draft.phoneCode}
                  onChange={(e) => update({ phoneCode: e.target.value })}
                >
                  {COUNTRY_CODES.map((c) => (
                    <option key={c.code + c.label} value={c.code}>
                      {c.label} ({c.code})
                    </option>
                  ))}
                </select>
              </span>
              <input
                id={id}
                aria-describedby={describedBy}
                aria-invalid={!!errors.phone}
                className="field"
                type="tel"
                inputMode="tel"
                autoComplete="tel-national"
                placeholder="6 12 34 56 78"
                value={draft.phoneNumber}
                onChange={(e) => update({ phoneNumber: e.target.value })}
              />
            </div>
          )}
        </Field>
        <Field label="E-mail" hint="Facultatif" error={errors.email}>
          {(id, describedBy) => (
            <input id={id} aria-describedby={describedBy} aria-invalid={!!errors.email} className="field" type="email" autoComplete="email" value={draft.email} onChange={(e) => update({ email: e.target.value })} />
          )}
        </Field>
        <Field label="Nom d'artiste" hint="Facultatif" error={errors.artist}>
          {(id, describedBy) => <input id={id} aria-describedby={describedBy} className="field" value={draft.artist} onChange={(e) => update({ artist: e.target.value })} />}
        </Field>
        <Field label="Nombre de participants" error={errors.participants}>
          {(id) => (
            <div className="flex items-stretch">
              <button type="button" className="field w-14 shrink-0 rounded-r-none px-0 text-center" onClick={() => update({ participants: Math.max(1, draft.participants - 1) })} aria-label="Moins de participants" disabled={draft.participants <= 1}>
                <Minus className="mx-auto size-4" />
              </button>
              <input
                id={id}
                className="field rounded-none border-x-0 text-center tabular-nums"
                inputMode="numeric"
                value={draft.participants}
                onChange={(e) => {
                  const n = Number(e.target.value.replace(/\D/g, '')) || 1;
                  update({ participants: Math.min(max, Math.max(1, n)) });
                }}
              />
              <button type="button" className="field w-14 shrink-0 rounded-l-none px-0 text-center" onClick={() => update({ participants: Math.min(max, draft.participants + 1) })} aria-label="Plus de participants" disabled={draft.participants >= max}>
                <Plus className="mx-auto size-4" />
              </button>
            </div>
          )}
        </Field>
        <Field label="Votre projet" hint="Facultatif" error={errors.project} className="sm:col-span-2">
          {(id, describedBy) => (
            <textarea id={id} aria-describedby={describedBy} rows={4} maxLength={2000} className="field resize-y" placeholder="Style, nombre de titres, besoins particuliers…" value={draft.project} onChange={(e) => update({ project: e.target.value })} />
          )}
        </Field>
        {/* Champ piège : invisible pour les humains, rempli par les robots */}
        <div className="absolute -left-[10000px] h-px w-px overflow-hidden" aria-hidden>
          <label>
            Site web
            <input tabIndex={-1} autoComplete="off" value={draft.website} onChange={(e) => update({ website: e.target.value })} />
          </label>
        </div>
      </div>

      <div className="mt-8 flex flex-col gap-4 border-t border-line pt-8">
        <Check2 checked={draft.terms} onChange={(v) => update({ terms: v })} error={errors.terms}>
          J'accepte les{' '}
          <button type="button" onClick={onOpenTerms} className="text-bone underline underline-offset-4 hover:text-accent">
            conditions de réservation
          </button>{' '}
          <span className="text-accent">*</span>
        </Check2>
        <Check2 checked={draft.consent} onChange={(v) => update({ consent: v })}>
          J'accepte de recevoir la confirmation ou le refus de ma réservation par WhatsApp (facultatif).
        </Check2>
      </div>
    </div>
  );
}

function Field({
  label,
  hint,
  error,
  required,
  className,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  className?: string;
  children: (id: string, describedBy?: string) => ReactNode;
}) {
  const id = `f-${label.replace(/\W+/g, '-').toLowerCase()}`;
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-2 flex justify-between text-[0.9375rem] font-medium text-bone">
        <span>
          {label}
          {required && <span className="text-accent"> *</span>}
        </span>
        {hint && <span className="text-sm font-normal text-smoke">{hint}</span>}
      </label>
      {children(id, error ? `${id}-err` : undefined)}
      {error && (
        <p id={`${id}-err`} className="mt-2 text-sm text-danger" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function Check2({ checked, onChange, children, error }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode; error?: string }) {
  return (
    <div>
      <label className="relative flex cursor-pointer items-start gap-3 text-sm leading-relaxed text-mist">
        <input type="checkbox" className="peer sr-only top-0 left-0" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-invalid={!!error} />
        <span
          className={cn(
            'mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border-2 transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-accent',
            checked ? 'border-accent bg-accent text-ink' : error ? 'border-danger' : 'border-line-strong',
          )}
          aria-hidden
        >
          {checked && <Check className="size-3.5" />}
        </span>
        <span>{children}</span>
      </label>
      {error && (
        <p className="ml-8 mt-1 text-sm text-danger" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

// -----------------------------------------------------------------------------
// Étape 4 — Récapitulatif
// -----------------------------------------------------------------------------
export function SummaryList({ service, draft, price, settings }: { service: Service; draft: Draft; price: PriceBreakdown; settings: SiteSettings }) {
  const tz = settings.timezone;
  const money = (n: number) => formatPrice(n, settings.currency, settings.locale);
  const rows: [string, ReactNode][] = [
    ['Prestation', service.name],
    ['Date', draft.slot ? formatDateFull(draft.slot.start, tz, settings.locale) : '—'],
    ['Heure de début', draft.slot ? formatTime(draft.slot.start, tz) : '—'],
    ['Heure de fin', draft.slot ? formatTime(draft.slot.end, tz) : '—'],
    ['Durée', formatDuration(draft.duration)],
    ['Ingénieur du son', price.withEngineer ? 'Oui' : 'Non'],
    ...(price.options.length ? [['Options', price.options.map((o) => `${o.option_name} (${money(o.price)})`).join(', ')] as [string, ReactNode]] : []),
    ['Participants', String(draft.participants)],
    ['Client', [draft.name, draft.artist && `« ${draft.artist} »`].filter(Boolean).join(' ')],
    ['Téléphone', formatPhone(toE164(draft.phoneCode, draft.phoneNumber))],
  ];
  if (draft.email) rows.push(['E-mail', draft.email]);
  if (draft.project) rows.push(['Projet', <span className="whitespace-pre-line">{draft.project}</span>]);

  return (
    <dl className="divide-y divide-line rounded-2xl bg-white/[0.03] px-4 sm:px-6">
      {rows.map(([k, v]) => (
        <div key={k} className="grid grid-cols-[7.5rem_1fr] gap-4 py-3.5 text-[0.9375rem] sm:grid-cols-[11rem_1fr]">
          <dt className="text-mist">{k}</dt>
          <dd className="break-words text-bone first-letter:uppercase">{v}</dd>
        </div>
      ))}
      <div className="flex items-baseline justify-between py-5">
        <dt className="font-semibold">
          Total estimé
          <span className="mt-1 block text-sm font-normal text-smoke">{priceDetail(price, draft.duration, money)}</span>
        </dt>
        <dd className="display-tight shrink-0 text-3xl">{totalLabel(price.total, settings.currency, settings.locale)}</dd>
      </div>
    </dl>
  );
}

/** « 2 heures × 450 DH / h, tarif dès 2 h » — explique le total estimé. */
export function priceDetail(price: PriceBreakdown, duration: number, money: (n: number) => string): string {
  if (price.quote) return 'Tarif établi par le studio après votre demande.';
  if (price.hourlyRate === null) return 'Forfait.';
  const parts = [`${formatDuration(duration)} × ${money(price.hourlyRate)} / h`];
  if (price.withEngineer && price.engineer === 0 && price.base > 0) parts.push('ingénieur du son et location compris');
  else if (price.engineer > 0) parts.push(`ingénieur + ${money(price.engineer)}`);
  if (price.tierApplied) parts.push('tarif dégressif appliqué');
  return parts.join(', ') + '. Règlement au studio.';
}
