import { Img, container } from '../components/ui';
import { useSite } from '../lib/site-data';
import { cn } from '../lib/utils';

export function About() {
  const { about, studio } = useSite().settings;
  const [main, secondary] = about.images;

  return (
    <section id="studio" className="relative pb-24 pt-10 sm:py-32 lg:py-40" aria-labelledby="studio-titre">
      <div className={cn(container, 'grid gap-12 lg:grid-cols-12 lg:gap-10')}>
        <div className="relative -mx-5 sm:mx-0 lg:col-span-6">
          <Img src={main} alt={`${studio.name}, la régie`} wrapperClassName="aspect-[4/5] sm:aspect-[16/11] lg:aspect-[4/5]" />
          {secondary && (
            <div className="absolute -bottom-8 right-5 w-[44%] border-[6px] border-ink sm:right-0 sm:w-[38%] lg:-right-10 lg:-bottom-12">
              <Img src={secondary} alt={`${studio.name}, la cabine`} wrapperClassName="aspect-[4/5]" />
            </div>
          )}
        </div>

        <div className="pt-4 lg:col-span-5 lg:col-start-8 lg:pt-16">
          <h2 id="studio-titre" className="display text-[clamp(2.3rem,9.6vw,4.75rem)]">
            {about.title}
          </h2>
          <p className="mt-6 max-w-[38ch] text-lg leading-relaxed text-bone/80">{about.intro}</p>

          <dl className="mt-12 grid gap-x-8 gap-y-8 sm:grid-cols-2">
            {about.pillars.map((p) => (
              <div key={p.title} className="border-t border-line pt-5">
                <dt className="text-[1.0625rem] font-semibold">{p.title}</dt>
                <dd className="mt-2 text-[0.9375rem] leading-relaxed text-mist">{p.text}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}
