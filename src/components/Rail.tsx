import { Children, useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '../lib/utils';

/**
 * Carrousel natif au doigt (scroll-snap), bord à bord sur mobile.
 * Indicateur de progression et boutons précédent / suivant.
 */
export function Rail({ children, label, itemClassName, className }: { children: ReactNode; label: string; itemClassName?: string; className?: string }) {
  const ref = useRef<HTMLUListElement>(null);
  const items = Children.toArray(children);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onScroll = () => {
      const first = el.children[0] as HTMLElement | undefined;
      if (!first) return;
      const step = first.offsetWidth + parseFloat(getComputedStyle(el).columnGap || '0');
      setIndex(Math.min(items.length - 1, Math.max(0, Math.round(el.scrollLeft / step))));
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [items.length]);

  useEffect(() => {
    ref.current?.scrollTo({ left: 0 });
    setIndex(0);
  }, [items.length]);

  const go = (dir: number) => {
    const el = ref.current;
    const target = el?.children[Math.min(items.length - 1, Math.max(0, index + dir))] as HTMLElement | undefined;
    if (el && target) el.scrollTo({ left: target.offsetLeft - el.offsetLeft - parseFloat(getComputedStyle(el).paddingLeft), behavior: 'smooth' });
  };

  return (
    <div className={className}>
      <ul
        ref={ref}
        aria-label={label}
        className="scrollbar-none -mx-5 flex snap-x snap-mandatory scroll-px-5 gap-3 overflow-x-auto overscroll-x-contain px-5 sm:-mx-8 sm:scroll-px-8 sm:px-8 lg:-mx-12 lg:scroll-px-12 lg:gap-4 lg:px-12"
      >
        {items.map((child, i) => (
          <li key={i} className={cn('shrink-0 snap-start', itemClassName)}>
            {child}
          </li>
        ))}
      </ul>
      {items.length > 1 && (
        <div className="mt-6 flex items-center gap-4">
          <div className="relative h-0.5 flex-1 overflow-hidden rounded-full bg-line-strong" aria-hidden>
            <span
              className="absolute inset-y-0 left-0 rounded-full bg-bone transition-[width] duration-300 ease-[var(--ease-studio)]"
              style={{ width: `${((index + 1) / items.length) * 100}%` }}
            />
          </div>
          <span className="label tabular-nums text-mist" aria-live="polite">
            {index + 1} sur {items.length}
          </span>
          <div className="hidden gap-2 sm:flex">
            <button type="button" onClick={() => go(-1)} disabled={index === 0} className="inline-flex size-11 items-center justify-center rounded-full border border-line-strong transition-colors hover:border-bone disabled:opacity-30" aria-label="Précédent">
              <ChevronLeft className="size-5" />
            </button>
            <button type="button" onClick={() => go(1)} disabled={index === items.length - 1} className="inline-flex size-11 items-center justify-center rounded-full border border-line-strong transition-colors hover:border-bone disabled:opacity-30" aria-label="Suivant">
              <ChevronRight className="size-5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
