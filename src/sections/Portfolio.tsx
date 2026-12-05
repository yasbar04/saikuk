import { useState } from 'react';
import { Play } from 'lucide-react';
import type { PortfolioItem } from '@shared/types';
import { Img, SectionHeading, container } from '../components/ui';
import { useSite } from '../lib/site-data';
import { embedUrl } from '../lib/utils';

/** Section facultative : masquée si désactivée dans l'administration ou vide. */
export function Portfolio() {
  const { portfolio, settings } = useSite();
  if (!settings.sections.portfolio_enabled || portfolio.length === 0) return null;

  return (
    <section id="portfolio" className="py-20 sm:py-28" aria-labelledby="portfolio-titre">
      <div className={container}>
        <SectionHeading id="portfolio-titre" title="Productions" intro="Titres enregistrés, mixés ou produits au studio." />
        <ul className="mt-12 grid gap-3 md:grid-cols-2">
          {portfolio.map((item) => (
            <li key={item.id} className="rounded-2xl bg-white/[0.04]">
              <Track item={item} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** Le lecteur externe n'est chargé qu'au clic (performances et vie privée). */
function Track({ item }: { item: PortfolioItem }) {
  const [active, setActive] = useState(false);
  const src = item.media_type === 'audio' ? null : embedUrl(item.media_type, item.media_url);
  const height = item.media_type === 'youtube' ? 'aspect-video' : item.media_type === 'spotify' ? 'h-[152px]' : 'h-[166px]';

  return (
    <article className="flex h-full flex-col gap-5 p-6 sm:p-8">
      <div className="flex items-start gap-5">
        {item.image_url && <Img src={item.image_url} alt="" wrapperClassName="size-20 shrink-0" />}
        <div>
          <p className="text-sm font-medium capitalize text-accent">{item.media_type}</p>
          <h3 className="display-tight mt-2 text-xl">{item.title}</h3>
          {item.artist && <p className="text-sm text-mist">{item.artist}</p>}
          {item.description && <p className="mt-2 text-sm text-mist">{item.description}</p>}
        </div>
      </div>
      {item.media_type === 'audio' ? (
        <audio controls preload="none" src={item.media_url} className="w-full">
          Votre navigateur ne lit pas cet extrait.
        </audio>
      ) : active && src ? (
        <iframe
          src={src}
          title={`${item.title} — lecteur`}
          className={`w-full border-0 ${height}`}
          loading="lazy"
          allow="autoplay; encrypted-media; picture-in-picture"
          sandbox="allow-scripts allow-same-origin allow-popups allow-presentation"
        />
      ) : (
        src && (
          <button
            type="button"
            onClick={() => setActive(true)}
            className="inline-flex h-12 items-center gap-2.5 self-start rounded-full bg-bone px-5 text-sm font-semibold text-ink transition-colors hover:bg-accent"
          >
            <Play className="size-4" /> Écouter l’extrait
          </button>
        )
      )}
    </article>
  );
}
