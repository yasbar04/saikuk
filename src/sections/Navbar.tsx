import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Menu, Phone, X } from 'lucide-react';
import { Logo } from '../components/Logo';
import { Button } from '../components/ui';
import { InstagramIcon, TikTokIcon, WhatsAppIcon } from '../components/BrandIcons';
import { useActiveSection, useScrolled } from '../hooks';
import { useSite } from '../lib/site-data';
import { useUi } from '../lib/ui-context';
import { cn, formatPhone, whatsappLink } from '../lib/utils';

export const NAV_LINKS = [
  { id: 'accueil', label: 'Accueil' },
  { id: 'studio', label: 'Le studio' },
  { id: 'equipements', label: 'Équipements' },
  { id: 'prestations', label: 'Prestations' },
  { id: 'galerie', label: 'Galerie' },
  { id: 'contact', label: 'Contact' },
];
const IDS = NAV_LINKS.map((l) => l.id);

export function Navbar() {
  const { settings } = useSite();
  const { openBooking } = useUi();
  const scrolled = useScrolled(40);
  const pastHero = useScrolled(typeof window !== 'undefined' ? window.innerHeight * 0.7 : 600);
  const active = useActiveSection(IDS);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    document.documentElement.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', onKey);
    return () => {
      document.documentElement.style.overflow = '';
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const { contact, studio } = settings;
  const wa = whatsappLink(contact.whatsapp);

  return (
    <header
      className={cn(
        'fixed inset-x-0 top-0 z-50 transition-[background-color,border-color,backdrop-filter] duration-500',
        scrolled || open ? 'border-b border-line bg-ink/80 backdrop-blur-xl' : 'border-b border-transparent',
      )}
    >
      <a href="#contenu" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:rounded-full focus:bg-bone focus:px-4 focus:py-2 focus:text-ink">
        Aller au contenu
      </a>
      <nav className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4 px-5 sm:h-20 sm:px-8 lg:px-12" aria-label="Navigation principale">
        <a href="#accueil" className="relative z-10 shrink-0" aria-label={`${studio.name}, retour en haut`} onClick={() => setOpen(false)}>
          <Logo name={studio.name} src={studio.logo_url} />
        </a>

        <ul className="hidden items-center gap-1 lg:flex">
          {NAV_LINKS.slice(1).map((l) => (
            <li key={l.id}>
              <a
                href={`#${l.id}`}
                aria-current={active === l.id ? 'true' : undefined}
                className={cn(
                  'rounded-full px-4 py-2 text-[0.9375rem] transition-colors duration-200',
                  active === l.id ? 'bg-white/10 text-bone' : 'text-mist hover:text-bone',
                )}
              >
                {l.label}
              </a>
            </li>
          ))}
        </ul>

        <div className="flex items-center gap-2">
          <Button size="sm" onClick={() => openBooking()} className={cn('transition-opacity duration-300', (open || pastHero) && 'max-sm:pointer-events-none max-sm:opacity-0')}>
            Réserver
          </Button>
          <button
            type="button"
            className="relative z-10 inline-flex size-11 items-center justify-center rounded-full border border-white/15 bg-white/5 backdrop-blur-md lg:hidden"
            aria-expanded={open}
            aria-controls="menu-mobile"
            aria-label={open ? 'Fermer le menu' : 'Ouvrir le menu'}
            onClick={() => setOpen((o) => !o)}
          >
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </nav>

      {/* Portail : le flou de l'en-tête (backdrop-filter) piégerait un élément fixed enfant */}
      {createPortal(
      <AnimatePresence>
        {open && (
          <motion.div
            id="menu-mobile"
            className="fixed inset-x-0 bottom-0 top-16 z-40 flex flex-col overflow-y-auto bg-ink px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:top-20 sm:px-8 lg:hidden"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            <ul className="flex flex-1 flex-col justify-center py-6">
              {NAV_LINKS.map((l, i) => (
                <motion.li key={l.id} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.03 * i, duration: 0.4, ease: [0.2, 0.7, 0.1, 1] }}>
                  <a href={`#${l.id}`} onClick={() => setOpen(false)} className={cn('display block py-2.5 text-[clamp(1.9rem,9.2vw,2.75rem)] leading-none', active === l.id ? 'text-bone' : 'text-bone/50')}>
                    {l.label}
                  </a>
                </motion.li>
              ))}
            </ul>
            <div className="flex flex-col gap-3">
              <Button
                size="lg"
                className="w-full"
                onClick={() => {
                  setOpen(false);
                  openBooking();
                }}
              >
                Réserver une session
              </Button>
              <div className="grid grid-cols-2 gap-3">
                {wa && (
                  <a href={wa} target="_blank" rel="noopener noreferrer" className="flex h-12 items-center justify-center gap-2 rounded-full border border-line-strong text-sm font-semibold">
                    <WhatsAppIcon className="size-4" /> WhatsApp
                  </a>
                )}
                {contact.phone && (
                  <a href={`tel:${contact.phone}`} className="flex h-12 items-center justify-center gap-2 rounded-full border border-line-strong text-sm font-semibold" aria-label={`Appeler le ${formatPhone(contact.phone)}`}>
                    <Phone className="size-4" /> Appeler
                  </a>
                )}
              </div>
              {(contact.instagram || contact.tiktok) && (
                <div className="flex justify-center gap-6 pt-2 text-mist">
                  {contact.instagram && (
                    <a href={contact.instagram} target="_blank" rel="noopener noreferrer" aria-label="Instagram" className="p-2 hover:text-bone">
                      <InstagramIcon className="size-5" />
                    </a>
                  )}
                  {contact.tiktok && (
                    <a href={contact.tiktok} target="_blank" rel="noopener noreferrer" aria-label="TikTok" className="p-2 hover:text-bone">
                      <TikTokIcon className="size-5" />
                    </a>
                  )}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>,
      document.body,
      )}
    </header>
  );
}
