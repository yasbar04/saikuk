import { useMemo, useState } from 'react';
import { DemoBadge, SectionHeading, container } from '../components/ui';
import { Rail } from '../components/Rail';
import { useSite } from '../lib/site-data';
import { cn } from '../lib/utils';

export function Equipment() {
  const { equipment } = useSite();
  const categories = useMemo(() => ['Tout', ...new Set(equipment.map((e) => e.category))], [equipment]);
  const [category, setCategory] = useState('Tout');
  const items = category === 'Tout' ? equipment : equipment.filter((e) => e.category === category);
  const hasDemo = equipment.some((e) => e.is_demo);

  if (equipment.length === 0) return null;

  return (
    <section id="equipements" className="overflow-hidden bg-coal/60 py-20 sm:py-28" aria-labelledby="equipements-titre">
      <div className={container}>
        <SectionHeading
          id="equipements-titre"
          title="Le matériel"
          intro={hasDemo ? 'Fiches d’exemple, remplacées bientôt par le matériel réel du studio.' : 'Le matériel disponible pendant vos sessions, de la prise de voix au set DJ.'}
        />

        <div className="scrollbar-none -mx-5 mt-10 flex gap-2 overflow-x-auto px-5 sm:mx-0 sm:flex-wrap sm:px-0" role="group" aria-label="Filtrer par catégorie">
          {categories.map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={category === c}
              onClick={() => setCategory(c)}
              className={cn(
                'h-10 shrink-0 rounded-full px-4 text-sm font-medium transition-colors duration-200',
                category === c ? 'bg-bone text-ink' : 'bg-white/[0.06] text-mist hover:text-bone',
              )}
            >
              {c}
            </button>
          ))}
        </div>

        <Rail key={category} label="Équipements" className="mt-8" itemClassName="w-[72vw] max-w-[340px] sm:w-[40vw] lg:w-[23%]">
          {items.map((e) => (
            <article key={e.id} className="group flex h-full flex-col">
              {/* Panneau clair : le fond blanc des photos produit s'y fond (mix-blend-multiply) */}
              <div className="relative overflow-hidden bg-[#ECEAE6]">
                {e.image_url ? (
                  <img
                    src={e.image_url}
                    alt={[e.name, e.brand, e.model].filter(Boolean).join(', ')}
                    loading="lazy"
                    decoding="async"
                    className="aspect-square w-full object-contain p-6 mix-blend-multiply transition-transform duration-700 ease-[var(--ease-studio)] group-hover:scale-[1.04] sm:p-8"
                  />
                ) : (
                  <div className="aspect-square" />
                )}
                {e.is_demo && <DemoBadge className="absolute left-3 top-3" />}
              </div>
              <div className="flex flex-1 flex-col pt-4">
                <p className="text-sm font-medium text-accent">{e.category}</p>
                <h3 className="display-tight mt-1 text-[1.25rem] leading-tight">{e.brand && e.model ? `${e.brand} ${e.model}` : e.name}</h3>
                {e.brand && !e.model && <p className="text-sm text-bone/70">{e.brand}</p>}
                {e.description && <p className="mt-1.5 text-[0.9375rem] leading-relaxed text-mist">{e.description}</p>}
              </div>
            </article>
          ))}
        </Rail>
      </div>
    </section>
  );
}
