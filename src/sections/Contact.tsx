import type { ReactNode } from 'react';
import { ChevronRight, Mail, MapPin, Phone } from 'lucide-react';
import { isoWeekday, todayInTz } from '@shared/time';
import { InstagramIcon, TikTokIcon, WhatsAppIcon } from '../components/BrandIcons';
import { container } from '../components/ui';
import { useSite } from '../lib/site-data';
import { DAY_LABELS, cn, directionsLink, formatPhone, whatsappLink } from '../lib/utils';

export function Contact() {
  const { settings, opening_hours } = useSite();
  const { contact, studio } = settings;
  const wa = whatsappLink(contact.whatsapp, `Bonjour ${studio.name}, `);
  const directions = directionsLink(contact.maps_query || contact.address);
  const today = isoWeekday(todayInTz(settings.timezone));

  return (
    <section id="contact" className="bg-coal/60 py-20 sm:py-28" aria-labelledby="contact-titre">
      <div className={container}>
        <h2 id="contact-titre" className="display max-w-[12ch] text-[clamp(2.4rem,10.4vw,6.25rem)]">
          Parlons de votre projet
        </h2>

        <div className="mt-12 grid gap-12 lg:grid-cols-12 lg:gap-10">
          {/* Actions : grandes cibles tactiles */}
          <ul className="flex flex-col gap-3 lg:col-span-6">
            {wa && <Action href={wa} icon={<WhatsAppIcon className="size-5" />} title="Écrire sur WhatsApp" detail="Réponse rapide de l’équipe" primary />}
            {contact.phone && <Action href={`tel:${contact.phone}`} icon={<Phone className="size-5" />} title="Appeler le studio" detail={formatPhone(contact.phone)} />}
            {directions ? (
              <Action href={directions} icon={<MapPin className="size-5" />} title="Obtenir l’itinéraire" detail={contact.address} />
            ) : (
              <li className="flex items-center gap-4 rounded-2xl bg-white/[0.04] p-5">
                <MapPin className="size-5 shrink-0 text-mist" />
                <span className="whitespace-pre-line">{contact.address}</span>
              </li>
            )}
            {contact.email && <Action href={`mailto:${contact.email}`} icon={<Mail className="size-5" />} title="Envoyer un e-mail" detail={contact.email} />}
            {(contact.instagram || contact.tiktok) && (
              <li className="flex gap-3 pt-2">
                {contact.instagram && <Social href={contact.instagram} label="Instagram" icon={<InstagramIcon className="size-5" />} />}
                {contact.tiktok && <Social href={contact.tiktok} label="TikTok" icon={<TikTokIcon className="size-5" />} />}
              </li>
            )}
          </ul>

          <div className="lg:col-span-5 lg:col-start-8">
            <h3 className="text-[1.0625rem] font-semibold">Horaires d’ouverture</h3>
            <table className="mt-4 w-full text-[0.9375rem]">
              <caption className="sr-only">Horaires d’ouverture du studio</caption>
              <tbody>
                {opening_hours.map((h) => {
                  const isToday = h.day_of_week === today;
                  return (
                    <tr key={h.day_of_week} className={cn('border-b border-line', isToday ? 'text-bone' : 'text-mist')}>
                      <th scope="row" className="py-3.5 text-left font-normal">
                        {DAY_LABELS[h.day_of_week]}
                        {isToday && <span className="ml-2 rounded-full bg-accent/15 px-2 py-0.5 text-xs font-medium text-accent">Aujourd’hui</span>}
                      </th>
                      <td className="py-3.5 text-right tabular-nums">{h.is_closed ? 'Fermé' : `${h.opening_time} – ${h.closing_time}`}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="mt-4 text-sm text-smoke">Accueil uniquement sur réservation.</p>
          </div>
        </div>
      </div>
    </section>
  );
}

function Action({ href, icon, title, detail, primary }: { href: string; icon: ReactNode; title: string; detail?: string | null; primary?: boolean }) {
  const external = href.startsWith('http');
  return (
    <li>
      <a
        href={href}
        {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
        className={cn(
          'flex items-center gap-4 rounded-2xl p-5 transition-colors duration-200',
          primary ? 'bg-accent text-ink hover:brightness-110' : 'bg-white/[0.04] hover:bg-white/[0.08]',
        )}
      >
        <span className={cn('inline-flex size-11 shrink-0 items-center justify-center rounded-full', primary ? 'bg-ink/10' : 'bg-white/[0.06] text-bone')}>{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{title}</span>
          {detail && <span className={cn('block truncate text-sm', primary ? 'text-ink/70' : 'text-mist')}>{detail}</span>}
        </span>
        <ChevronRight className={cn('size-5 shrink-0', primary ? 'text-ink/60' : 'text-smoke')} aria-hidden />
      </a>
    </li>
  );
}

function Social({ href, label, icon }: { href: string; label: string; icon: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex h-12 items-center gap-2 rounded-full border border-line-strong px-5 text-sm font-semibold text-bone transition-colors hover:border-bone">
      {icon}
      {label}
    </a>
  );
}
