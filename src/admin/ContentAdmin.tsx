import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { cn } from '../lib/utils';
import type { AdminMe } from './AdminApp';
import { EntityEditor } from './EntityEditor';
import { Input, MediaField, PageHeader, Panel, Textarea } from './kit';
import { SettingsForm } from './SettingsForm';

const TABS = [
  { id: 'studio', label: 'Studio & accueil' },
  { id: 'equipment', label: 'Équipements' },
  { id: 'gallery', label: 'Galerie' },
  { id: 'portfolio', label: 'Portfolio' },
  { id: 'contact', label: 'Coordonnées' },
  { id: 'legal', label: 'Textes légaux' },
] as const;

export default function ContentAdmin({ me }: { me: AdminMe }) {
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('studio');
  const storage = me.storage;

  return (
    <div>
      <PageHeader title="Contenu du site" />
      {!storage && (
        <p className="mb-6 border-l-2 border-warning bg-warning/5 px-4 py-3 text-sm text-mist">
          Supabase Storage n'est pas configuré : saisissez des URL d'images (https://…) ou configurez SUPABASE_SERVICE_ROLE_KEY pour téléverser.
        </p>
      )}
      <div className="scrollbar-none -mx-4 mb-6 flex gap-1 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        {TABS.map((t) => (
          <button key={t.id} type="button" onClick={() => setTab(t.id)} className={cn('label shrink-0 border px-3 py-2', tab === t.id ? 'border-bone bg-bone text-ink' : 'border-line text-mist hover:text-bone')}>
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'studio' && (
        <div className="space-y-6">
          <Panel title="Identité">
            <SettingsForm
              settingKey="studio"
              storage={storage}
              fields={[
                { key: 'name', label: 'Nom du studio', type: 'text' },
                { key: 'city', label: 'Ville', type: 'text' },
                { key: 'tagline', label: 'Slogan', type: 'text', full: true },
                { key: 'description', label: 'Description courte', type: 'textarea' },
                { key: 'logo_url', label: 'Logo (laisser vide pour le logo typographique)', type: 'media', folder: 'logo' },
              ]}
            />
          </Panel>
          <Panel title="Section principale (hero)">
            <SettingsForm
              settingKey="hero"
              storage={storage}
              fields={[
                { key: 'title_line1', label: 'Titre — ligne 1', type: 'text' },
                { key: 'title_line2', label: 'Titre — ligne 2', type: 'text' },
                { key: 'text', label: 'Texte de présentation', type: 'textarea' },
                { key: 'image_url', label: 'Grande photographie (ordinateur)', type: 'media', folder: 'hero' },
                { key: 'image_mobile_url', label: 'Photographie au format portrait pour mobile (facultatif)', type: 'media', folder: 'hero' },
                { key: 'video_url', label: 'Vidéo (MP4/WebM muette, ≤ 8 Mo, ou lien https externe)', type: 'media', folder: 'hero', accept: 'video/mp4,video/webm' },
                { key: 'poster_url', label: 'Image de remplacement de la vidéo', type: 'media', folder: 'hero' },
              ]}
            />
          </Panel>
          <Panel title="Présentation du studio">
            <SettingsForm settingKey="about" storage={storage} fields={[{ key: 'title', label: 'Titre', type: 'text', full: true }, { key: 'intro', label: 'Introduction', type: 'textarea' }]}>
              {(value, set) => <AboutExtras value={value} set={set} storage={storage} />}
            </SettingsForm>
          </Panel>
        </div>
      )}

      {tab === 'equipment' && (
        <Panel title="Équipements">
          <EntityEditor
            table="equipment"
            storage={storage}
            addLabel="Nouvel équipement"
            fields={[
              { key: 'category', label: 'Catégorie', type: 'text', required: true, hint: 'ex. Microphones' },
              { key: 'name', label: 'Nom', type: 'text', required: true },
              { key: 'brand', label: 'Marque', type: 'text' },
              { key: 'model', label: 'Modèle', type: 'text' },
              { key: 'description', label: 'Description', type: 'textarea' },
              { key: 'image_url', label: 'Photo', type: 'media', folder: 'equipment' },
              { key: 'is_active', label: 'Visible', type: 'bool' },
              { key: 'is_demo', label: 'Donnée de démonstration', type: 'bool' },
            ]}
            defaults={{ category: 'Microphones', is_active: true, is_demo: false }}
            title={(r) => `${r.name}`}
            subtitle={(r) => [r.category, r.brand, r.model].filter(Boolean).join(' · ')}
            thumb={(r) => r.image_url as string | null}
          />
        </Panel>
      )}

      {tab === 'gallery' && (
        <Panel title="Galerie">
          <EntityEditor
            table="gallery"
            storage={storage}
            addLabel="Nouvelle photo"
            fields={[
              { key: 'image_url', label: 'Photo', type: 'media', folder: 'gallery' },
              { key: 'alt_text', label: 'Texte alternatif (description pour l’accessibilité et le SEO)', type: 'text', full: true, required: true },
              { key: 'category', label: 'Catégorie', type: 'text' },
              { key: 'is_active', label: 'Visible', type: 'bool' },
              { key: 'is_demo', label: 'Donnée de démonstration', type: 'bool' },
            ]}
            defaults={{ is_active: true, is_demo: false, alt_text: '' }}
            title={(r) => String(r.alt_text || 'Sans description')}
            subtitle={(r) => String(r.category ?? '')}
            thumb={(r) => r.image_url as string}
          />
          <p className="mt-3 text-xs text-smoke">Publiez uniquement des photos dont vous détenez les droits, et des artistes ayant donné leur accord.</p>
        </Panel>
      )}

      {tab === 'portfolio' && (
        <div className="space-y-6">
          <Panel title="Affichage">
            <SettingsForm settingKey="sections" storage={storage} fields={[{ key: 'portfolio_enabled', label: 'Afficher la section Portfolio sur le site', type: 'bool', full: true }]} />
          </Panel>
          <Panel title="Productions">
            <EntityEditor
              table="portfolio"
              storage={storage}
              addLabel="Nouvelle production"
              fields={[
                { key: 'title', label: 'Titre', type: 'text', required: true },
                { key: 'artist', label: 'Artiste', type: 'text' },
                {
                  key: 'media_type',
                  label: 'Type',
                  type: 'select',
                  options: [
                    { value: 'spotify', label: 'Spotify' },
                    { value: 'soundcloud', label: 'SoundCloud' },
                    { value: 'youtube', label: 'YouTube' },
                    { value: 'audio', label: 'Extrait audio (URL https)' },
                  ],
                },
                { key: 'media_url', label: 'Lien (https)', type: 'url', required: true },
                { key: 'description', label: 'Description', type: 'textarea' },
                { key: 'image_url', label: 'Pochette', type: 'media', folder: 'portfolio' },
                { key: 'is_active', label: 'Visible', type: 'bool' },
              ]}
              defaults={{ media_type: 'spotify', is_active: true }}
              title={(r) => String(r.title)}
              subtitle={(r) => [r.artist, r.media_type].filter(Boolean).join(' · ')}
              thumb={(r) => r.image_url as string | null}
            />
            <p className="mt-3 text-xs text-smoke">Ajoutez uniquement des productions réalisées au studio, avec l'accord des artistes.</p>
          </Panel>
        </div>
      )}

      {tab === 'contact' && (
        <Panel title="Coordonnées et réseaux sociaux">
          <SettingsForm
            settingKey="contact"
            storage={storage}
            fields={[
              { key: 'address', label: 'Adresse', type: 'textarea', rows: 2 },
              { key: 'maps_query', label: "Destination pour l'itinéraire", type: 'text', hint: "vide = l'adresse", nullable: true, full: true },
              { key: 'phone', label: 'Téléphone (format +33…)', type: 'text', nullable: true },
              { key: 'whatsapp', label: 'WhatsApp public (format +33…)', type: 'text', nullable: true },
              { key: 'email', label: 'E-mail', type: 'text', nullable: true },
              { key: 'instagram', label: 'Instagram (URL https)', type: 'text', nullable: true },
              { key: 'tiktok', label: 'TikTok (URL https)', type: 'text', nullable: true },
            ]}
          />
          <p className="mt-4 text-xs text-smoke">
            Le numéro WhatsApp public sert au bouton « Nous contacter » (lien wa.me). Les notifications automatiques de réservation utilisent le numéro configuré côté serveur (WHATSAPP_ADMIN_PHONE_NUMBER).
          </p>
        </Panel>
      )}

      {tab === 'legal' && (
        <Panel title="Textes légaux (texte brut)">
          <SettingsForm
            settingKey="legal"
            storage={storage}
            fields={[
              { key: 'notice', label: 'Mentions légales', type: 'textarea', rows: 10 },
              { key: 'privacy', label: 'Politique de confidentialité', type: 'textarea', rows: 10 },
              { key: 'terms', label: 'Conditions de réservation', type: 'textarea', rows: 10 },
            ]}
          />
        </Panel>
      )}
    </div>
  );
}

function AboutExtras({ value, set, storage }: { value: Record<string, unknown>; set: (k: string, v: unknown) => void; storage: boolean }) {
  const pillars = (value.pillars as { title: string; text: string }[]) ?? [];
  const images = (value.images as string[]) ?? [];
  const setPillar = (i: number, patch: Partial<{ title: string; text: string }>) => set('pillars', pillars.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  return (
    <>
      <div className="space-y-3 sm:col-span-2">
        <p className="label text-smoke">Points clés</p>
        {pillars.map((p, i) => (
          <div key={i} className="grid gap-2 border border-line p-3 sm:grid-cols-[12rem_1fr_auto]">
            <Input aria-label="Titre" value={p.title} onChange={(e) => setPillar(i, { title: e.target.value })} />
            <Textarea aria-label="Texte" rows={2} value={p.text} onChange={(e) => setPillar(i, { text: e.target.value })} />
            <button type="button" aria-label="Supprimer" className="self-center text-smoke hover:text-danger" onClick={() => set('pillars', pillars.filter((_, j) => j !== i))}>
              <Trash2 className="size-4" />
            </button>
          </div>
        ))}
        {pillars.length < 8 && (
          <button type="button" className="label inline-flex items-center gap-2 text-accent" onClick={() => set('pillars', [...pillars, { title: '', text: '' }])}>
            <Plus className="size-3.5" /> Ajouter un point
          </button>
        )}
      </div>
      {[0, 1].map((i) => (
        <div key={i} className="sm:col-span-2">
          <MediaField
            label={i === 0 ? 'Photo principale' : 'Photo secondaire'}
            value={images[i] ?? null}
            folder="general"
            storage={storage}
            onChange={(v) => {
              const next = [...images];
              next[i] = v ?? '';
              set('images', next.filter(Boolean));
            }}
          />
        </div>
      ))}
    </>
  );
}

