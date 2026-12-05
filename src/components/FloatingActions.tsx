import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { WhatsAppIcon } from './BrandIcons';
import { Button } from './ui';
import { useSite } from '../lib/site-data';
import { useUi } from '../lib/ui-context';
import { whatsappLink } from '../lib/utils';

/**
 * Mobile : barre fixe dans la zone du pouce (Réserver + WhatsApp), affichée
 * après le hero et masquée en bas de page.
 * Ordinateur : bouton WhatsApp flottant discret.
 */
export function FloatingActions() {
  const { settings } = useSite();
  const { openBooking, bookingOpen } = useUi();
  const [pastHero, setPastHero] = useState(false);
  const [nearEnd, setNearEnd] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setPastHero(window.scrollY > window.innerHeight * 0.7);
      setNearEnd(window.innerHeight + window.scrollY > document.documentElement.scrollHeight - 120);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  const wa = whatsappLink(settings.contact.whatsapp, `Bonjour ${settings.studio.name}, `);
  const show = pastHero && !nearEnd && !bookingOpen;

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          key="bar"
          className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:inset-x-auto sm:right-6 sm:bottom-6 sm:p-0"
          initial={{ y: '120%', opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: '120%', opacity: 0 }}
          transition={{ duration: 0.35, ease: [0.2, 0.7, 0.1, 1] }}
        >
          <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-white/10 bg-ink/75 p-1.5 shadow-[0_12px_40px_-10px_rgba(0,0,0,0.8)] backdrop-blur-xl sm:border-0 sm:bg-transparent sm:p-0 sm:shadow-none sm:backdrop-blur-none">
            <Button className="flex-1 sm:hidden" onClick={() => openBooking()}>
              Réserver une session
            </Button>
            {wa && (
              <a
                href={wa}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Écrire au studio sur WhatsApp"
                className="inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-white/10 text-bone transition-colors hover:bg-white/20 sm:border sm:border-line-strong sm:bg-coal/90 sm:backdrop-blur"
              >
                <WhatsAppIcon className="size-5" />
              </a>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
