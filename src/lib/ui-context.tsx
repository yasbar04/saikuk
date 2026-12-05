// État global léger de la page publique : ouverture de la réservation et des
// textes légaux (sans changement de page).
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

export type LegalKind = 'notice' | 'privacy' | 'terms';

interface UiState {
  bookingOpen: boolean;
  bookingServiceId: string | null;
  openBooking: (serviceId?: string) => void;
  closeBooking: () => void;
  legal: LegalKind | null;
  openLegal: (kind: LegalKind) => void;
  closeLegal: () => void;
}

const UiContext = createContext<UiState | null>(null);

export function UiProvider({ children }: { children: ReactNode }) {
  const [bookingOpen, setBookingOpen] = useState(false);
  const [bookingServiceId, setServiceId] = useState<string | null>(null);
  const [legal, setLegal] = useState<LegalKind | null>(null);

  const openBooking = useCallback((serviceId?: string) => {
    setServiceId(serviceId ?? null);
    setBookingOpen(true);
  }, []);
  const closeBooking = useCallback(() => setBookingOpen(false), []);
  const openLegal = useCallback((kind: LegalKind) => setLegal(kind), []);
  const closeLegal = useCallback(() => setLegal(null), []);

  const value = useMemo(
    () => ({ bookingOpen, bookingServiceId, openBooking, closeBooking, legal, openLegal, closeLegal }),
    [bookingOpen, bookingServiceId, openBooking, closeBooking, legal, openLegal, closeLegal],
  );
  return <UiContext.Provider value={value}>{children}</UiContext.Provider>;
}

export function useUi(): UiState {
  const ctx = useContext(UiContext);
  if (!ctx) throw new Error('UiProvider manquant');
  return ctx;
}
