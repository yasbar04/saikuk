import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { X } from 'lucide-react';
import { cn } from '../lib/utils';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  hideTitle?: boolean;
  children: ReactNode;
  /** dialog : grande fenêtre (plein écran sur mobile) — side : panneau latéral */
  variant?: 'dialog' | 'side' | 'compact';
  className?: string;
}

let openCount = 0;
// Pile des fenêtres ouvertes : seule la plus haute réagit au clavier.
const stack: string[] = [];

/** Fenêtre modale accessible : piège du focus, Échap, verrouillage du défilement. */
export function Modal({ open, onClose, title, hideTitle, children, variant = 'dialog', className }: ModalProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    openCount++;
    stack.push(titleId);
    document.documentElement.style.overflow = 'hidden';
    const t = window.setTimeout(() => {
      const target = panelRef.current?.querySelector<HTMLElement>('[data-autofocus]') ?? panelRef.current;
      target?.focus({ preventScroll: true });
    }, 30);

    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== titleId) return;
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
      }
      if (e.key === 'Tab' && panelRef.current) {
        const focusables = [...panelRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), iframe, [tabindex]:not([tabindex="-1"])',
        )].filter((el) => el.offsetParent !== null);
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('keydown', onKey);
      openCount--;
      const i = stack.lastIndexOf(titleId);
      if (i >= 0) stack.splice(i, 1);
      if (openCount === 0) document.documentElement.style.overflow = '';
      previouslyFocused?.focus?.({ preventScroll: true });
    };
  }, [open, titleId]);

  const panelMotion =
    variant === 'side'
      ? { initial: { x: '100%' }, animate: { x: 0 }, exit: { x: '100%' } }
      : { initial: { opacity: 0, y: reduce ? 0 : 24 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: reduce ? 0 : 16 } };

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[100] flex items-stretch justify-center sm:items-center" role="presentation">
          <motion.div
            className="absolute inset-0 bg-black/80 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            onClick={onClose}
            aria-hidden
          />
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            {...panelMotion}
            transition={{ duration: reduce ? 0 : 0.45, ease: [0.2, 0.7, 0.1, 1] }}
            className={cn(
              'relative flex flex-col overflow-clip bg-ink text-bone outline-none',
              variant === 'dialog' && 'h-full w-full sm:h-[min(92dvh,900px)] sm:w-[min(94vw,1180px)] sm:border sm:border-line',
              variant === 'compact' && 'm-auto max-h-[90dvh] w-[min(94vw,720px)] border border-line',
              variant === 'side' && 'ml-auto h-full w-full max-w-xl border-l border-line',
              className,
            )}
          >
            <div className={cn('flex shrink-0 items-center justify-between gap-4 border-b border-line px-5 py-3 sm:px-8')}>
              <h2 id={titleId} className={cn('text-[0.9375rem] font-semibold', hideTitle && 'sr-only')}>
                {title}
              </h2>
              <button
                type="button"
                onClick={onClose}
                className="-mr-1 inline-flex size-11 items-center justify-center rounded-full bg-white/[0.06] text-bone transition-colors hover:bg-white/[0.12]"
                aria-label="Fermer"
              >
                <X className="size-5" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
