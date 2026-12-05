import { RotateCw } from 'lucide-react';
import { BookingModal } from './booking/BookingModal';
import { FloatingActions } from './components/FloatingActions';
import { LegalModal } from './components/LegalModal';
import { Button, Spinner } from './components/ui';
import { SiteDataProvider, useSiteDataState } from './lib/site-data';
import { UiProvider } from './lib/ui-context';
import { About } from './sections/About';
import { Contact } from './sections/Contact';
import { Equipment } from './sections/Equipment';
import { Footer } from './sections/Footer';
import { Gallery } from './sections/Gallery';
import { Hero } from './sections/Hero';
import { Navbar } from './sections/Navbar';
import { Portfolio } from './sections/Portfolio';
import { Services } from './sections/Services';

function Site() {
  const { data, error, reload } = useSiteDataState();
  if (!data) {
    return (
      <div className="flex min-h-[100svh] flex-col items-center justify-center gap-6 px-6 text-center">
        {error ? (
          <>
            <p className="text-mist">Le site est momentanément indisponible. {error}</p>
            <Button variant="outline" onClick={reload}>
              <RotateCw className="size-4" /> Réessayer
            </Button>
          </>
        ) : (
          <Spinner />
        )}
      </div>
    );
  }
  return (
    <UiProvider>
      <Navbar />
      <main id="contenu">
        <Hero />
        <About />
        <Equipment />
        <Services />
        <Gallery />
        <Portfolio />
        <Contact />
      </main>
      <Footer />
      <FloatingActions />
      <BookingModal />
      <LegalModal />
    </UiProvider>
  );
}

export default function PublicSite() {
  return (
    <SiteDataProvider>
      <Site />
    </SiteDataProvider>
  );
}
