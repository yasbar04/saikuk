import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ChevronLeft, ChevronRight, Expand, X } from 'lucide-react';
import { DemoBadge, Img, SectionHeading, container } from '../components/ui';
import { Rail } from '../components/Rail';
import { useSite } from '../lib/site-data';
import { cn } from '../lib/utils';
import type { GalleryItem } from '@shared/types';

// Ordinateur : grille éditoriale. Mobile : carrousel au doigt.
const SPANS = ['md:col-span-7 md:row-span-2', 'md:col-span-5', 'md:col-span-5', 'md:col-span-4', 'md:col-span-4', 'md:col-span-4'];

export function Gallery() {
  const { gallery } = useSite();
  const [index, setIndex] = useState<number | null>(null);
  if (gallery.length === 0) return null;

  const tile = (g: GalleryItem, i: number, wrapper: string) => (
    <button type="button" onClick={() => setIndex(i)} className="group relative block h-full w-full overflow-hidden" aria-label={`Agrandir : ${g.alt_text || `photo ${i + 1}`}`}>
      <Img src={g.image_url} alt={g.alt_text} wrapperClassName={wrapper} className="transition-transform duration-700 group-hover:scale-[1.03]" />
      <span className="absolute right-3 top-3 inline-flex size-9 items-center justify-center rounded-full bg-black/45 text-bone backdrop-blur-md md:opacity-0 md:transition-opacity md:group-hover:opacity-100" aria-hidden>
        <Expand className="size-4" />
      </span>
      {g.is_demo && <DemoBadge className="absolute bottom-3 left-3" />}
    </button>
  );

  return (
    <section id="galerie" className="overflow-hidden py-20 sm:py-28" aria-labelledby="galerie-titre">
      <div className={container}>
        <SectionHeading id="galerie-titre" title="Dans le studio" intro="Touchez une photo pour l’afficher en plein écran." />

        <Rail label="Galerie" className="mt-10 md:hidden" itemClassName="w-[84vw]">
          {gallery.map((g, i) => (
            <div key={g.id}>{tile(g, i, 'aspect-[4/5]')}</div>
          ))}
        </Rail>

        <ul className="mt-12 hidden auto-rows-[18vw] grid-cols-12 gap-3 md:grid 2xl:auto-rows-[260px]">
          {gallery.map((g, i) => (
            <li key={g.id} className={cn('relative', SPANS[i % SPANS.length])}>
              {tile(g, i, 'h-full')}
            </li>
          ))}
        </ul>
      </div>
      <Lightbox items={gallery} index={index} onChange={setIndex} />
    </section>
  );
}

function Lightbox({ items, index, onChange }: { items: GalleryItem[]; index: number | null; onChange: (i: number | null) => void }) {
  const reduce = useReducedMotion();
  const [direction, setDirection] = useState(0);
  const go = useCallback(
    (delta: number) => {
      if (index === null) return;
      setDirection(delta);
      onChange((index + delta + items.length) % items.length);
    },
    [index, items.length, onChange],
  );

  useEffect(() => {
    if (index === null) return;
    const previous = document.activeElement as HTMLElement | null;
    document.documentElement.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onChange(null);
      if (e.key === 'ArrowRight') go(1);
      if (e.key === 'ArrowLeft') go(-1);
    };
    document.addEventListener('keydown', onKey);
    document.getElementById('lightbox-close')?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.documentElement.style.overflow = '';
      previous?.focus();
    };
  }, [index, go, onChange]);

  const item = index !== null ? items[index] : null;

  return createPortal(
    <AnimatePresence>
      {item && index !== null && (
        <motion.div
          className="fixed inset-0 z-[110] flex flex-col bg-ink/97"
          role="dialog"
          aria-modal="true"
          aria-label="Visionneuse d'images"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
        >
          <div className="flex items-center justify-between px-5 py-4 sm:px-8">
            <p className="label text-mist">
              {index + 1} sur {items.length}
            </p>
            <button id="lightbox-close" type="button" onClick={() => onChange(null)} className="inline-flex size-11 items-center justify-center text-mist hover:text-bone" aria-label="Fermer la visionneuse">
              <X className="size-6" />
            </button>
          </div>
          <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden px-2 sm:px-20">
            <AnimatePresence mode="popLayout" initial={false} custom={direction}>
              <motion.img
                key={item.id}
                src={item.image_url}
                alt={item.alt_text}
                className="max-h-full max-w-full touch-pan-y object-contain select-none"
                custom={direction}
                initial={{ opacity: 0, x: reduce ? 0 : direction * 60 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: reduce ? 0 : direction * -60 }}
                transition={{ duration: 0.4, ease: [0.2, 0.7, 0.1, 1] }}
                drag={items.length > 1 ? 'x' : false}
                dragConstraints={{ left: 0, right: 0 }}
                dragElastic={0.4}
                onDragEnd={(_, info) => {
                  if (info.offset.x < -60) go(1);
                  else if (info.offset.x > 60) go(-1);
                }}
                draggable={false}
              />
            </AnimatePresence>
            {items.length > 1 && (
              <>
                <button type="button" onClick={() => go(-1)} className="absolute left-3 top-1/2 hidden size-12 -translate-y-1/2 items-center justify-center rounded-full border border-line-strong bg-ink/60 text-bone transition-colors hover:border-bone sm:inline-flex" aria-label="Image précédente">
                  <ChevronLeft className="size-5" />
                </button>
                <button type="button" onClick={() => go(1)} className="absolute right-3 top-1/2 hidden size-12 -translate-y-1/2 items-center justify-center rounded-full border border-line-strong bg-ink/60 text-bone transition-colors hover:border-bone sm:inline-flex" aria-label="Image suivante">
                  <ChevronRight className="size-5" />
                </button>
              </>
            )}
          </div>
          <div className="flex items-center justify-between gap-4 px-5 py-5 sm:px-8">
            <p className="text-sm text-mist">{item.alt_text}</p>
            {items.length > 1 && (
              <div className="flex gap-2 sm:hidden">
                <button type="button" onClick={() => go(-1)} className="inline-flex size-11 items-center justify-center rounded-full border border-line-strong" aria-label="Image précédente">
                  <ChevronLeft className="size-5" />
                </button>
                <button type="button" onClick={() => go(1)} className="inline-flex size-11 items-center justify-center rounded-full border border-line-strong" aria-label="Image suivante">
                  <ChevronRight className="size-5" />
                </button>
              </div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
