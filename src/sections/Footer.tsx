import { Logo } from '../components/Logo';
import { container } from '../components/ui';
import { useSite } from '../lib/site-data';
import { useUi } from '../lib/ui-context';
import { cn, formatPhone } from '../lib/utils';
import { NAV_LINKS } from './Navbar';

export function Footer() {
  const { settings } = useSite();
  const { openLegal } = useUi();
  const { contact, studio } = settings;
  const year = new Date().getFullYear();

  return (
    <footer className="border-t border-line pb-12 pt-16">
      <div className={cn(container, 'grid gap-12 md:grid-cols-12')}>
        <div className="md:col-span-5">
          <Logo name={studio.name} src={studio.logo_url} />
          <p className="mt-5 max-w-[32ch] text-[0.9375rem] leading-relaxed text-mist">{studio.tagline}</p>
          <address className="mt-6 space-y-1.5 text-[0.9375rem] not-italic text-mist">
            <p className="whitespace-pre-line">{contact.address}</p>
            {contact.phone && (
              <p>
                <a href={`tel:${contact.phone}`} className="hover:text-bone">
                  {formatPhone(contact.phone)}
                </a>
              </p>
            )}
            {contact.email && (
              <p>
                <a href={`mailto:${contact.email}`} className="hover:text-bone">
                  {contact.email}
                </a>
              </p>
            )}
          </address>
        </div>
        <nav className="md:col-span-3" aria-label="Plan du site">
          <ul className="grid grid-cols-2 gap-x-6 gap-y-3 text-[0.9375rem] md:grid-cols-1">
            {NAV_LINKS.map((l) => (
              <li key={l.id}>
                <a href={`#${l.id}`} className="text-mist transition-colors hover:text-bone">
                  {l.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <ul className="space-y-3 text-[0.9375rem] md:col-span-4">
          {(
            [
              ['notice', 'Mentions légales'],
              ['privacy', 'Politique de confidentialité'],
              ['terms', 'Conditions de réservation'],
            ] as const
          ).map(([kind, label]) => (
            <li key={kind}>
              <button type="button" onClick={() => openLegal(kind)} className="text-mist transition-colors hover:text-bone">
                {label}
              </button>
            </li>
          ))}
        </ul>
      </div>
      <p className={cn(container, 'mt-14 text-sm text-smoke')}>
        © {year} {studio.name}
      </p>
    </footer>
  );
}
