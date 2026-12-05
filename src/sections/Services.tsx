import { contactRequestMessage, serviceRates } from '@shared/offer';
import { formatDuration } from '@shared/time';
import type { Service } from '@shared/types';
import { SectionHeading, container } from '../components/ui';
import { useSite } from '../lib/site-data';
import { useUi } from '../lib/ui-context';
import { whatsappLink } from '../lib/utils';

const cardClass =
  'group flex h-full w-full flex-col gap-4 rounded-2xl bg-white/[0.04] p-5 text-left transition-colors duration-200 hover:bg-white/[0.07] active:bg-white/[0.09] sm:p-6';

export function Services() {
  const { services, settings } = useSite();
  const { openBooking } = useUi();
  const studio = settings.studio.name;

  return (
    <section id="prestations" className="py-20 sm:py-28" aria-labelledby="prestations-titre">
      <div className={container}>
        <SectionHeading
          id="prestations-titre"
          title="Prestations"
          intro="Choisissez une salle, un créneau, puis envoyez votre demande sur WhatsApp. Le studio la confirme rapidement."
        />

        <ul className="mt-12 grid gap-3 lg:grid-cols-2">
          {services.map((s) => {
            const rates = serviceRates(s, settings.currency, settings.locale);
            const body = <ServiceBody s={s} rates={rates} />;

            if (s.booking_mode === 'request') {
              const kind = s.pricing_type === 'quote' && s.cta_label !== 'Nous contacter' ? 'quote' : 'contact';
              const href = whatsappLink(settings.contact.whatsapp, contactRequestMessage(studio, s.name, kind));
              const label = s.cta_label ?? 'Demander un devis';
              return (
                <li key={s.id}>
                  <a
                    href={href ?? '#contact'}
                    {...(href ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                    className={cardClass}
                    aria-label={`${label} : ${s.name}`}
                  >
                    {body}
                    <Footer note={href ? 'Réponse sur WhatsApp' : 'Coordonnées en bas de page'} cta={label} />
                  </a>
                </li>
              );
            }

            return (
              <li key={s.id}>
                <button type="button" onClick={() => openBooking(s.id)} className={cardClass} aria-label={`Réserver : ${s.name}, ${rates.main}`}>
                  {body}
                  <Footer note={`Dès ${formatDuration(s.min_duration)}`} cta="Réserver" />
                </button>
              </li>
            );
          })}
        </ul>
        <p className="mt-6 max-w-[70ch] text-sm leading-relaxed text-smoke">
          Tarifs en dirhams marocains (DH). Le matériel de chaque salle est compris dans sa location. Aucun paiement en ligne : le règlement se fait au studio. Chaque
          demande est soumise à la confirmation du studio.
        </p>
      </div>
    </section>
  );
}

function ServiceBody({ s, rates }: { s: Service; rates: ReturnType<typeof serviceRates> }) {
  return (
    <>
      <span className="flex w-full items-start justify-between gap-4">
        <span className="display-tight text-[1.375rem] leading-tight sm:text-[1.6rem]">{s.name}</span>
        <span className="shrink-0 text-right">
          <span className={rates.unit ? 'display-tight block text-[1.375rem] leading-tight sm:text-[1.6rem]' : 'block pt-1 text-[0.9375rem] font-semibold text-bone'}>
            {rates.main}
          </span>
          {rates.unit && <span className="text-[0.8125rem] text-mist">{rates.unit}</span>}
        </span>
      </span>
      <span className="max-w-[52ch] text-[0.9375rem] leading-relaxed text-mist">{s.description}</span>
      {rates.details.length > 0 && (
        <span className="flex flex-col gap-1.5">
          {rates.details.map((d) => (
            <span key={d} className="flex items-start gap-2 text-[0.875rem] text-bone/85">
              <span className="mt-[0.45rem] size-1.5 shrink-0 rounded-full bg-accent" aria-hidden />
              {d}
            </span>
          ))}
        </span>
      )}
      {s.equipment_included && (
        <span className="text-[0.8125rem] leading-snug text-mist">
          <span className="font-medium text-bone/85">Matériel compris : </span>
          {s.equipment_included}
        </span>
      )}
    </>
  );
}

function Footer({ note, cta }: { note: string; cta: string }) {
  return (
    <span className="mt-auto flex w-full items-end justify-between gap-4 pt-1">
      <span className="text-[0.8125rem] leading-snug text-smoke">{note}</span>
      <span className="shrink-0 rounded-full bg-bone px-4 py-2 text-sm font-semibold text-ink transition-colors group-hover:bg-accent">{cta}</span>
    </span>
  );
}
