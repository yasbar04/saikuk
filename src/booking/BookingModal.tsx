import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowLeft, CircleCheck } from 'lucide-react';
import { computePrice } from '@shared/pricing';
import { bookingRequestSchema } from '@shared/schemas';
import { formatDateFull, formatDuration, formatPrice, formatTime } from '@shared/time';
import type { BookingCreated } from '@shared/types';
import { Modal } from '../components/Modal';
import { Button, ButtonLink } from '../components/ui';
import { WhatsAppIcon } from '../components/BrandIcons';
import { ApiError, api } from '../lib/api';
import { useSite } from '../lib/site-data';
import { useUi } from '../lib/ui-context';
import { cn, whatsappLink } from '../lib/utils';
import { clearAvailabilityCache } from './Calendar';
import { StepDate, StepDetails, StepService, StepTitle, SummaryList, priceDetail } from './Steps';
import { bookingRequestMessage, totalLabel } from '@shared/offer';
import { Turnstile, turnstileEnabled } from './Turnstile';
import { toE164, type Draft, type FieldErrors } from './types';

const STEPS = ['Prestation', 'Date & horaire', 'Coordonnées', 'Récapitulatif'];

function emptyDraft(defaultCode: string): Draft {
  return {
    serviceId: null,
    duration: 60,
    withEngineer: false,
    optionIds: [],
    date: null,
    slot: null,
    name: '',
    phoneCode: defaultCode,
    phoneNumber: '',
    email: '',
    artist: '',
    participants: 1,
    project: '',
    terms: false,
    consent: false,
    website: '',
  };
}

export function BookingModal() {
  const { services: allServices, settings } = useSite();
  const services = useMemo(() => allServices.filter((s) => s.booking_mode === 'slot'), [allServices]);
  const { bookingOpen, bookingServiceId, closeBooking, openLegal } = useUi();
  const reduce = useReducedMotion();
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<Draft>(() => emptyDraft(settings.booking.default_country_code));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<BookingCreated | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [turnstileKey, setTurnstileKey] = useState(0);
  const [turnstileError, setTurnstileError] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const contentRef = useRef<HTMLDivElement>(null);

  const service = services.find((s) => s.id === draft.serviceId) ?? null;
  const update = (patch: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setErrors((e) => {
      const next = { ...e };
      for (const k of Object.keys(patch)) delete next[k as keyof FieldErrors];
      if ('phoneNumber' in patch || 'phoneCode' in patch) delete next.phone;
      return next;
    });
  };

  // Ouverture : présélection éventuelle de la prestation, données fraîches.
  useEffect(() => {
    if (!bookingOpen) return;
    clearAvailabilityCache();
    setRefreshKey((k) => k + 1);
    if (result) {
      setResult(null);
      setDraft(emptyDraft(settings.booking.default_country_code));
      setStep(0);
    }
    if (bookingServiceId) {
      const s = services.find((x) => x.id === bookingServiceId);
      if (s && s.id !== draft.serviceId) {
        setDraft((d) => ({ ...d, serviceId: s.id, duration: s.min_duration, optionIds: [], withEngineer: s.engineer_mode === 'included', date: null, slot: null }));
        setStep(0);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookingOpen, bookingServiceId]);

  const price = useMemo(() => {
    if (!service) return null;
    const options = service.options.filter((o) => draft.optionIds.includes(o.id));
    return computePrice({ service, options, durationMinutes: draft.duration, withEngineer: draft.withEngineer });
  }, [service, draft.optionIds, draft.duration, draft.withEngineer]);

  const payload = () => ({
    service_id: draft.serviceId ?? '',
    start_at: draft.slot?.start ?? '',
    duration_minutes: draft.duration,
    with_engineer: draft.withEngineer,
    option_ids: draft.optionIds,
    customer_name: draft.name,
    artist_name: draft.artist,
    phone: toE164(draft.phoneCode, draft.phoneNumber),
    email: draft.email,
    participants: draft.participants,
    project_description: draft.project,
    terms_accepted: draft.terms as true,
    whatsapp_consent: draft.consent,
    turnstile_token: token ?? undefined,
    website: draft.website,
  });

  function validateDetails(): boolean {
    const r = bookingRequestSchema.safeParse({ ...payload(), terms_accepted: draft.terms });
    const map: Record<string, keyof FieldErrors> = {
      customer_name: 'name',
      phone: 'phone',
      email: 'email',
      artist_name: 'artist',
      participants: 'participants',
      project_description: 'project',
      terms_accepted: 'terms',
    };
    const next: FieldErrors = {};
    if (!r.success) {
      for (const issue of r.error.issues) {
        const field = map[String(issue.path[0])];
        if (field && !next[field]) next[field] = issue.message.startsWith('Too small') || issue.message.includes('>=') ? 'Champ requis' : issue.message;
      }
    }
    if (draft.name.trim().length < 2) next.name = 'Indiquez votre prénom et votre nom';
    if (!draft.terms) next.terms = 'Vous devez accepter les conditions de réservation';
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  const canContinue = [Boolean(service), Boolean(draft.slot), true, !submitting && (!turnstileEnabled || Boolean(token))][step];

  function goTo(next: number) {
    setStep(next);
    setSubmitError(null);
    contentRef.current?.scrollTo({ top: 0 });
  }

  async function next() {
    if (step === 2 && !validateDetails()) return;
    if (step < 3) return goTo(step + 1);
    setSubmitting(true);
    setSubmitError(null);
    try {
      const created = await api<BookingCreated>('/api/bookings', { method: 'POST', json: payload() });
      setResult(created);
    } catch (e) {
      const err = e as ApiError;
      setSubmitError(err.message);
      if (['slot_unavailable', 'outside_opening_hours', 'slot_blocked'].includes(err.code)) {
        clearAvailabilityCache();
        setRefreshKey((k) => k + 1);
        update({ slot: null });
      }
      setToken(null);
      setTurnstileKey((k) => k + 1);
    } finally {
      setSubmitting(false);
    }
  }

  const money = (n: number) => formatPrice(n, settings.currency, settings.locale);
  const tz = settings.timezone;
  const wa = whatsappLink(settings.contact.whatsapp);

  return (
    <Modal open={bookingOpen} onClose={closeBooking} title={result ? 'Demande enregistrée' : 'Réserver une session'}>
      {result ? (
        <Confirmation
          result={result}
          onClose={closeBooking}
          whatsapp={wa}
          message={bookingRequestMessage({
            studioName: settings.studio.name,
            serviceName: service?.name ?? '',
            reference: result.reference,
            startAt: result.start_at,
            endAt: result.end_at,
            durationMinutes: draft.duration,
            engineerOffered: service?.engineer_mode === 'optional',
            withEngineer: price?.withEngineer ?? false,
            total: result.total_price,
            currency: result.currency,
            customerName: draft.name,
            timezone: settings.timezone,
            locale: settings.locale,
          })}
        />
      ) : (
        <div className="flex h-full flex-col lg:flex-row">
          {/* Récapitulatif latéral (ordinateur) */}
          <aside className="hidden w-[340px] shrink-0 flex-col justify-between border-r border-line bg-coal/50 p-8 lg:flex">
            <div>
              <ol className="flex flex-col gap-1">
                {STEPS.map((label, i) => (
                  <li key={label}>
                    <button
                      type="button"
                      disabled={i > step}
                      onClick={() => goTo(i)}
                      className={cn('flex w-full items-center gap-4 py-2.5 text-left text-sm transition-colors', i === step ? 'text-bone' : i < step ? 'text-mist hover:text-bone' : 'text-smoke')}
                      aria-current={i === step ? 'step' : undefined}
                    >
                      <span className={cn('inline-flex size-7 items-center justify-center rounded-full text-xs font-semibold', i === step ? 'bg-accent text-ink' : 'bg-white/[0.06]')}>{i + 1}</span>
                      {label}
                      {i < step && <CircleCheck className="ml-auto size-4 text-accent" aria-label="terminé" />}
                    </button>
                  </li>
                ))}
              </ol>
              {service && (
                <div className="mt-10 border-t border-line pt-8">
                  <p className="text-sm text-mist">Votre session</p>
                  <p className="display-tight mt-2 text-2xl">{service.name}</p>
                  <p className="mt-2 text-sm text-mist">{formatDuration(draft.duration)}{price?.withEngineer ? ' · avec ingénieur' : ''}</p>
                  {draft.slot && (
                    <p className="mt-1 text-sm text-mist first-letter:uppercase">
                      {formatDateFull(draft.slot.start, tz, settings.locale)}, {formatTime(draft.slot.start, tz)} – {formatTime(draft.slot.end, tz)}
                    </p>
                  )}
                </div>
              )}
            </div>
            {price && (
              <div className="border-t border-line pt-6">
                <p className="text-sm text-mist">Total estimé</p>
                <p className="display-tight mt-2 text-4xl">{totalLabel(price.total, settings.currency, settings.locale)}</p>
                <p className="mt-2 text-xs leading-relaxed text-smoke">{priceDetail(price, draft.duration, money)}</p>
              </div>
            )}
          </aside>

          <div className="flex min-h-0 flex-1 flex-col">
            {/* Progression (mobile) */}
            <div className="flex gap-1 px-5 pt-4 lg:hidden" aria-hidden>
              {STEPS.map((_, i) => (
                <span key={i} className={cn('h-1 flex-1 rounded-full transition-colors duration-500', i <= step ? 'bg-accent' : 'bg-line-strong')} />
              ))}
            </div>
            <div ref={contentRef} className="min-h-0 flex-1 overflow-y-auto px-5 py-8 sm:px-10 sm:py-10">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={step}
                  initial={{ opacity: 0, x: reduce ? 0 : 24 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: reduce ? 0 : -24 }}
                  transition={{ duration: 0.3, ease: [0.2, 0.7, 0.1, 1] }}
                >
                  {step === 0 && <StepService services={services} settings={settings} draft={draft} update={update} price={price} />}
                  {step === 1 && <StepDate settings={settings} draft={draft} update={update} refreshKey={refreshKey} />}
                  {step === 2 && <StepDetails settings={settings} draft={draft} update={update} errors={errors} onOpenTerms={() => openLegal('terms')} />}
                  {step === 3 && service && price && (
                    <div>
                      <StepTitle index={4} title="Récapitulatif">
                        Vérifiez les informations. Votre demande sera ensuite envoyée au studio sur WhatsApp, puis confirmée par lui. Aucun paiement en ligne : règlement au studio.
                      </StepTitle>
                      <SummaryList service={service} draft={draft} price={price} settings={settings} />
                      <div className="mt-6">
                        <Turnstile onToken={(t) => (setToken(t), t && setTurnstileError(false))} onError={() => setTurnstileError(true)} resetKey={turnstileKey} />
                        {turnstileEnabled && !token && (
                          <p className="mt-2 text-xs text-smoke" aria-live="polite">
                            {turnstileError
                              ? 'La vérification anti-robot n’a pas pu se charger. Désactivez un éventuel bloqueur de contenu, ou contactez le studio sur WhatsApp.'
                              : 'Vérification anti-robot en cours…'}
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </motion.div>
              </AnimatePresence>
              {submitError && (
                <div className="mt-6 border-l-2 border-danger bg-danger/10 px-4 py-3 text-sm text-bone" role="alert">
                  {submitError}
                  {!draft.slot && step === 3 && (
                    <button type="button" className="ml-2 underline underline-offset-4" onClick={() => goTo(1)}>
                      Choisir un autre créneau
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="flex shrink-0 items-center justify-between gap-3 border-t border-line bg-ink px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-10">
              {step > 0 ? (
                <button type="button" onClick={() => goTo(step - 1)} className="inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-bone hover:bg-white/[0.1]" aria-label="Étape précédente">
                  <ArrowLeft className="size-5" />
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-4">
                {price && step < 3 && <span className="display-tight text-xl tabular-nums lg:hidden">{totalLabel(price.total, settings.currency, settings.locale)}</span>}
                <Button onClick={next} disabled={!canContinue} loading={submitting} className={step === 3 ? 'max-sm:px-5 max-sm:text-sm' : undefined}>
                  {step < 3 ? 'Continuer' : 'Envoyer ma demande de réservation'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}

function Confirmation({ result, onClose, whatsapp, message }: { result: BookingCreated; onClose: () => void; whatsapp: string | null; message: string }) {
  const { settings } = useSite();
  const tz = settings.timezone;
  const href = whatsapp ? `${whatsapp}?text=${encodeURIComponent(message)}` : null;
  return (
    <div className="mx-auto flex min-h-full max-w-2xl flex-col justify-center px-5 py-12 sm:px-10">
      <CircleCheck className="size-12 text-accent" aria-hidden />
      <h3 className="display mt-8 text-[clamp(2.4rem,9vw,3.6rem)]">Demande enregistrée</h3>
      <p className="mt-6 text-lg leading-relaxed text-mist">
        {href
          ? 'Dernière étape : envoyez votre demande au studio sur WhatsApp. Le message est déjà rédigé, il ne vous reste qu’à l’envoyer. La réservation sera confirmée par le studio.'
          : 'Votre demande de réservation est enregistrée. Notre équipe vous contactera prochainement pour confirmer votre session.'}
      </p>

      {href && (
        <ButtonLink href={href} size="lg" className="mt-8 w-full sm:w-auto" data-testid="whatsapp-request">
          <WhatsAppIcon className="size-5" /> Envoyer ma demande sur WhatsApp
        </ButtonLink>
      )}

      <div className="mt-8 rounded-2xl bg-white/[0.04] p-6">
        <p className="text-sm text-mist">Référence de la demande</p>
        <p className="display-tight mt-1 text-3xl tabular-nums text-bone" data-testid="booking-reference">
          {result.reference}
        </p>
        <p className="mt-4 text-sm text-mist first-letter:uppercase">
          {formatDateFull(result.start_at, tz, settings.locale)}, {formatTime(result.start_at, tz)} – {formatTime(result.end_at, tz)}
        </p>
        <p className="mt-1 text-sm text-mist">
          Total estimé : <span className="font-semibold text-bone">{totalLabel(result.total_price, result.currency, settings.locale)}</span> · règlement au studio
        </p>
        <p className="mt-2 text-xs text-smoke">Statut : en attente de confirmation. Conservez cette référence.</p>
      </div>
      <div className="mt-8">
        <Button variant={href ? 'outline' : 'primary'} onClick={onClose}>
          Fermer
        </Button>
      </div>
    </div>
  );
}
