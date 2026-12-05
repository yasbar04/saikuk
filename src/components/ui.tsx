import { forwardRef, useState, type AnchorHTMLAttributes, type ButtonHTMLAttributes, type ImgHTMLAttributes, type ReactNode } from 'react';
import { LoaderCircle } from 'lucide-react';
import { cn } from '../lib/utils';

type Variant = 'primary' | 'outline' | 'ghost' | 'light' | 'glass';
type Size = 'sm' | 'md' | 'lg';

/**
 * Boutons « pilule », comme les touches d'une console : seuls les éléments
 * interactifs sont arrondis, les photos et panneaux restent à angles droits.
 */
export function buttonClass(variant: Variant = 'primary', size: Size = 'md', extra?: string) {
  return cn(
    'relative inline-flex select-none items-center justify-center gap-2.5 whitespace-nowrap rounded-full font-semibold tracking-[-0.005em]',
    'transition-[color,background-color,border-color,transform,box-shadow] duration-200 ease-[var(--ease-studio)] active:scale-[0.97]',
    'disabled:opacity-45 disabled:active:scale-100',
    size === 'sm' && 'h-10 px-4 text-[0.8125rem]',
    size === 'md' && 'h-12 px-6 text-[0.9375rem]',
    size === 'lg' && 'h-14 px-7 text-base',
    variant === 'primary' && 'bg-accent text-ink shadow-[0_8px_30px_-8px_var(--accent)] hover:brightness-110',
    variant === 'light' && 'bg-bone text-ink hover:bg-white',
    variant === 'outline' && 'border border-line-strong text-bone hover:border-bone hover:bg-bone/5',
    variant === 'glass' && 'border border-white/15 bg-white/10 text-bone backdrop-blur-md hover:bg-white/15',
    variant === 'ghost' && 'px-0 text-bone underline decoration-line-strong underline-offset-[6px] hover:decoration-accent',
    extra,
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; loading?: boolean; arrow?: boolean };

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant, size, loading, className, children, type = 'button', arrow: _arrow, ...rest },
  ref,
) {
  return (
    <button ref={ref} type={type} className={buttonClass(variant, size, className)} aria-busy={loading || undefined} {...rest}>
      {loading && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
});

type LinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & { variant?: Variant; size?: Size; arrow?: boolean };

export function ButtonLink({ variant, size, className, children, arrow: _arrow, ...rest }: LinkProps) {
  const external = rest.href?.startsWith('http');
  return (
    <a className={buttonClass(variant, size, className)} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})} {...rest}>
      {children}
    </a>
  );
}

/** Image à chargement différé, fondu à l'arrivée et étalonnage commun. */
export function Img({ className, wrapperClassName, alt, loading = 'lazy', ...rest }: ImgHTMLAttributes<HTMLImageElement> & { wrapperClassName?: string }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <span className={cn('relative block overflow-hidden bg-coal', wrapperClassName)}>
      <img
        alt={alt ?? ''}
        loading={loading}
        decoding="async"
        onLoad={() => setLoaded(true)}
        ref={(el) => {
          if (el?.complete && el.naturalWidth > 0) setLoaded(true);
        }}
        className={cn('photo h-full w-full object-cover transition-[opacity,transform] duration-700 ease-[var(--ease-studio)]', loaded ? 'opacity-100' : 'opacity-0', className)}
        {...rest}
      />
    </span>
  );
}

export function DemoBadge({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center rounded-full bg-ink/70 px-2.5 py-1 text-[0.6875rem] font-medium text-mist backdrop-blur', className)} title="Contenu de démonstration à remplacer">
      Démo
    </span>
  );
}

/** En-tête de section : un titre et, si utile, une phrase d'introduction. */
export function SectionHeading({ id, title, intro, children, className }: { id: string; title: ReactNode; intro?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col gap-5 md:flex-row md:items-end md:justify-between', className)}>
      <h2 id={id} className="display text-[clamp(2.3rem,9.6vw,5rem)]">
        {title}
      </h2>
      {(intro || children) && (
        <div className="max-w-md text-[1.0625rem] leading-relaxed text-mist md:pb-2 md:text-right">
          {intro}
          {children}
        </div>
      )}
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <LoaderCircle className={cn('size-5 animate-spin text-mist', className)} aria-label="Chargement" />;
}

/** Conteneur de page : gouttières confortables sur mobile. */
export const container = 'mx-auto w-full max-w-[1440px] px-5 sm:px-8 lg:px-12';
