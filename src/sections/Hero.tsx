import { useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Button } from '../components/ui';
import { useMediaQuery, useSaveData } from '../hooks';
import { openingStatus } from '../lib/hours';
import { useSite } from '../lib/site-data';
import { useUi } from '../lib/ui-context';
import { cn } from '../lib/utils';

const ease = [0.2, 0.7, 0.1, 1] as const;

export function Hero() {
  const { settings, opening_hours } = useSite();
  const { openBooking } = useUi();
  const { hero } = settings;
  const reduce = useReducedMotion();
  const desktop = useMediaQuery('(min-width: 768px)');
  const saveData = useSaveData();
  const showVideo = Boolean(hero.video_url) && desktop && !saveData && !reduce;

  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  const status = useMemo(() => openingStatus(opening_hours, settings.timezone, now), [opening_hours, settings.timezone, now]);

  const enter = (delay: number) =>
    reduce ? {} : { initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.9, delay, ease } };

  return (
    <section id="accueil" className="relative isolate flex min-h-[600px] flex-col overflow-hidden h-[100svh]" aria-label="Présentation">
      <div className={cn('absolute inset-0 -z-10', !reduce && 'hero-settle')} aria-hidden>
        {showVideo ? (
          <video className="photo h-full w-full object-cover" src={hero.video_url!} poster={hero.poster_url ?? hero.image_url ?? undefined} autoPlay muted loop playsInline preload="metadata" disablePictureInPicture />
        ) : (
          hero.image_url && (
            <picture>
              {hero.image_mobile_url && <source media="(max-width: 767px)" srcSet={hero.image_mobile_url} />}
              <img src={hero.image_url} alt="" className="photo h-full w-full object-cover" fetchPriority="high" decoding="async" />
            </picture>
          )
        )}
      </div>
      {/* Lisibilité : assombrissement progressif vers le bas, où se trouve le texte */}
      <div className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(8,8,8,0.5)_0%,rgba(8,8,8,0.12)_22%,rgba(8,8,8,0.62)_42%,rgba(8,8,8,0.9)_64%,#080808_100%)] md:bg-[linear-gradient(180deg,rgba(8,8,8,0.55)_0%,rgba(8,8,8,0.05)_28%,rgba(8,8,8,0.4)_55%,#080808_96%)]" aria-hidden />
      <div className="absolute inset-0 -z-10 hidden bg-gradient-to-r from-ink/70 to-transparent md:block" aria-hidden />

      <div className="mx-auto w-full max-w-[1440px] px-5 pt-[5.5rem] sm:px-8 sm:pt-28 lg:px-12">
        <motion.p
          {...enter(0.2)}
          className="inline-flex items-center gap-2.5 rounded-full border border-white/15 bg-black/35 py-2 pl-3 pr-4 text-[0.8125rem] font-medium text-bone backdrop-blur-md"
        >
          <span className={cn('relative flex size-2', status.open ? 'text-accent' : 'text-smoke')} aria-hidden>
            {status.open && !reduce && <span className="absolute inline-flex size-full animate-ping rounded-full bg-current opacity-70" />}
            <span className="relative inline-flex size-2 rounded-full bg-current" />
          </span>
          {status.label}
        </motion.p>
      </div>

      <div className="mx-auto mt-auto w-full max-w-[1440px] px-5 pb-[max(1.75rem,env(safe-area-inset-bottom))] sm:px-8 sm:pb-14 lg:px-12">
        <motion.h1 {...enter(0.1)} className="display max-w-[14ch] text-[clamp(2.8rem,11.4vw,9.5rem)] leading-[0.86]">
          <span className="block">{hero.title_line1}</span>
          <span className="block text-bone/60">{hero.title_line2}</span>
        </motion.h1>

        <div className="mt-6 flex flex-col gap-7 sm:mt-8 md:flex-row md:items-end md:justify-between">
          <motion.p {...enter(0.35)} className="max-w-[34ch] text-[1.0625rem] leading-relaxed text-bone/80 sm:text-lg">
            {hero.text}
          </motion.p>
          <motion.div {...enter(0.5)} className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <Button size="lg" onClick={() => openBooking()} className="w-full sm:w-auto">
              Réserver une session
            </Button>
            <a href="#studio" className="text-center text-[0.9375rem] font-semibold text-bone underline decoration-white/30 underline-offset-[6px] transition-colors hover:decoration-accent sm:px-4">
              Découvrir le studio
            </a>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
