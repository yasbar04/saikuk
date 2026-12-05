import { cn } from '../lib/utils';

/** Logo : image téléversée depuis l'admin, sinon wordmark typographique. */
export function Logo({ name, src, className }: { name: string; src?: string | null; className?: string }) {
  if (src) return <img src={src} alt={name} className={cn('h-10 w-auto sm:h-11', className)} />;
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <span className="flex h-5 items-end gap-[3px]" aria-hidden>
        <span className="h-3 w-[3px] bg-bone" />
        <span className="h-5 w-[3px] bg-bone" />
        <span className="h-2 w-[3px] bg-bone" />
        <span className="mb-[3px] ml-0.5 size-[7px] rounded-full bg-accent" />
      </span>
      <span className="display text-[1.05rem] tracking-[0.02em]">{name}</span>
    </span>
  );
}
