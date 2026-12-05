import type { AdminMe } from './AdminApp';
import { PageHeader, Panel } from './kit';
import { SettingsForm } from './SettingsForm';

export default function SettingsAdmin({ me }: { me: AdminMe }) {
  const storage = me.storage;
  return (
    <div className="space-y-6">
      <PageHeader title="Paramètres" />

      <Panel title="Réservations">
        <SettingsForm
          settingKey="booking"
          storage={storage}
          fields={[
            { key: 'slot_step_minutes', label: 'Intervalle des créneaux (min)', type: 'number', hint: 'ex. 30' },
            { key: 'duration_step_minutes', label: 'Pas des durées proposées (min)', type: 'number' },
            { key: 'buffer_minutes', label: 'Temps de préparation entre deux sessions (min)', type: 'number' },
            { key: 'pending_expiry_minutes', label: "Délai d'expiration des demandes (min)", type: 'number', hint: '1440 = 24 h' },
            { key: 'min_notice_minutes', label: 'Délai minimal avant une session (min)', type: 'number' },
            { key: 'max_days_ahead', label: 'Réservation possible jusqu’à (jours)', type: 'number' },
            { key: 'max_duration_minutes', label: 'Durée maximale d’une réservation (min)', type: 'number' },
            { key: 'max_participants', label: 'Nombre maximal de participants', type: 'number' },
            { key: 'max_pending_per_phone', label: 'Demandes en attente max. par numéro', type: 'number', hint: 'anti-spam' },
            { key: 'reference_prefix', label: 'Préfixe des références', type: 'text', hint: 'ex. STUDIO' },
            { key: 'default_country_code', label: 'Indicatif téléphonique par défaut', type: 'text', hint: '+33' },
          ]}
        />
      </Panel>

      <div className="grid gap-6 xl:grid-cols-3">
        <Panel title="Devise">
          <SettingsForm settingKey="currency" scalar storage={storage} fields={[{ key: 'value', label: 'Code ISO 4217', type: 'text', hint: 'EUR, CHF, CAD, XOF…', full: true }]} />
        </Panel>
        <Panel title="Fuseau horaire">
          <SettingsForm settingKey="timezone" scalar storage={storage} fields={[{ key: 'value', label: 'Fuseau IANA', type: 'text', hint: 'Europe/Paris', full: true }]} />
        </Panel>
        <Panel title="Langue / format">
          <SettingsForm settingKey="locale" scalar storage={storage} fields={[{ key: 'value', label: 'Locale', type: 'text', hint: 'fr-FR', full: true }]} />
        </Panel>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title="Notifications WhatsApp aux clients">
          <SettingsForm settingKey="notifications" storage={storage} fields={[{ key: 'customer_enabled', label: 'Envoyer la confirmation / le refus au client (si consentement)', type: 'bool', full: true }]} />
          <p className="mt-4 text-xs text-smoke">
            Nécessite des modèles WhatsApp « utility » approuvés par Meta (WHATSAPP_CUSTOMER_CONFIRMED_TEMPLATE / _REJECTED_TEMPLATE). Chaque message envoyé à un client peut être facturé par Meta.
          </p>
        </Panel>
        <Panel title="Couleur d'accent">
          <SettingsForm settingKey="theme" storage={storage} fields={[{ key: 'accent', label: 'Couleur', type: 'color', full: true }]} />
        </Panel>
      </div>

      <Panel title="Référencement (SEO)">
        <SettingsForm
          settingKey="seo"
          storage={storage}
          fields={[
            { key: 'title', label: 'Titre de la page', type: 'text', full: true },
            { key: 'description', label: 'Méta-description', type: 'textarea' },
            { key: 'site_url', label: 'URL du site', type: 'text', hint: 'https://www.nomdustudio.com', full: true },
            { key: 'og_image', label: 'Image de partage (1200×630)', type: 'media', folder: 'general' },
          ]}
        />
      </Panel>

      <Panel title="Conservation des données">
        <SettingsForm settingKey="privacy" storage={storage} fields={[{ key: 'retention_months', label: 'Anonymiser les réservations terminées après (mois)', type: 'number', full: true }]} />
        <p className="mt-4 text-xs text-smoke">Exécuté chaque nuit : nom, téléphone, e-mail, projet et notes sont effacés des réservations terminées, refusées, annulées ou expirées.</p>
      </Panel>

      <Panel title="Secrets et intégrations">
        <p className="text-sm text-mist">
          Les identifiants WhatsApp, Turnstile et Supabase sont des secrets serveur : ils se configurent avec <code className="tabular-nums text-bone">npx wrangler secret put</code> et ne sont jamais
          stockés dans la base ni visibles ici. Voir docs/DEPLOIEMENT.md.
        </p>
      </Panel>
    </div>
  );
}
