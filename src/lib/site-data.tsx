// Contenu public du site : injecté dans le HTML par le Worker (rendu immédiat,
// SEO) ou, à défaut, chargé depuis /api/site.
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { SiteData } from '@shared/types';
import { api } from './api';
import { applyAccent } from './utils';

function readInjected(): SiteData | null {
  const el = document.getElementById('site-data');
  if (!el?.textContent) return null;
  try {
    return JSON.parse(el.textContent) as SiteData;
  } catch {
    return null;
  }
}

type State = { data: SiteData | null; error: string | null; reload: () => void };
const SiteDataContext = createContext<State>({ data: null, error: null, reload: () => undefined });

export function SiteDataProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<SiteData | null>(() => readInjected());
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (data) return;
    let cancelled = false;
    api<SiteData>('/api/site')
      .then((d) => !cancelled && setData(d))
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [data, attempt]);

  useEffect(() => {
    if (data) applyAccent(data.settings.theme?.accent);
  }, [data]);

  return (
    <SiteDataContext.Provider value={{ data, error, reload: () => (setError(null), setAttempt((a) => a + 1)) }}>
      {children}
    </SiteDataContext.Provider>
  );
}

export const useSiteDataState = () => useContext(SiteDataContext);

/** À utiliser uniquement sous un composant qui garantit que les données sont chargées. */
export function useSite(): SiteData {
  const { data } = useContext(SiteDataContext);
  if (!data) throw new Error('Données du site non chargées');
  return data;
}
