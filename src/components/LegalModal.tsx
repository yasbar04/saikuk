import { Modal } from './Modal';
import { useSite } from '../lib/site-data';
import { useUi, type LegalKind } from '../lib/ui-context';

export const LEGAL_TITLES: Record<LegalKind, string> = {
  notice: 'Mentions légales',
  privacy: 'Politique de confidentialité',
  terms: 'Conditions de réservation',
};

export function LegalModal() {
  const { settings } = useSite();
  const { legal, closeLegal } = useUi();
  return (
    <Modal open={legal !== null} onClose={closeLegal} title={legal ? LEGAL_TITLES[legal] : ''} variant="compact">
      {legal && (
        <div className="px-5 py-8 sm:px-10 sm:py-10">
          <h3 className="display-tight text-2xl uppercase">{LEGAL_TITLES[legal]}</h3>
          {/* Texte brut : aucun HTML interprété (protection XSS) */}
          <div className="mt-6 whitespace-pre-line text-[0.95rem] leading-relaxed text-mist">{settings.legal[legal]}</div>
        </div>
      )}
    </Modal>
  );
}
