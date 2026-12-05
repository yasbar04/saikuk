import { useState } from 'react';
import { formatDuration, formatPrice } from '@shared/time';
import type { Service } from '@shared/types';
import { cn } from '../lib/utils';
import type { AdminMe } from './AdminApp';
import { EntityEditor, type FieldDef } from './EntityEditor';
import { PageHeader, Panel, useLoad } from './kit';
import { useAdminSettings } from './useAdminSettings';

const PRICING = [
  { value: 'hourly', label: 'Tarif horaire' },
  { value: 'fixed', label: 'Forfait' },
  { value: 'quote', label: 'Sur devis (prix sur demande)' },
];

const SERVICE_FIELDS: FieldDef[] = [
  { key: 'name', label: 'Nom', type: 'text', required: true, full: true },
  { key: 'description', label: 'Description', type: 'textarea' },
  { key: 'pricing_type', label: 'Type de tarif', type: 'select', options: PRICING },
  { key: 'price', label: 'Prix', type: 'number', step: '0.01', hint: 'par heure, forfait, 0 si sur devis' },
  { key: 'tier_min_duration', label: 'Tarif dégressif dès (min)', type: 'number', step: '15', hint: 'ex. 120 = dès 2 h, vide = aucun' },
  { key: 'tier_price', label: 'Prix horaire dégressif', type: 'number', step: '0.01', hint: 'appliqué à toute la session' },
  { key: 'min_duration', label: 'Durée minimale (min)', type: 'number', step: '15' },
  { key: 'max_duration', label: 'Durée maximale (min)', type: 'number', step: '15' },
  {
    key: 'engineer_mode',
    label: 'Ingénieur du son',
    type: 'select',
    options: [
      { value: 'none', label: 'Non proposé' },
      { value: 'optional', label: 'En option' },
      { value: 'included', label: 'Inclus' },
    ],
  },
  { key: 'engineer_hourly_price', label: 'Tarif ingénieur / heure', type: 'number', step: '0.01' },
  { key: 'engineer_replaces_price', label: 'Avec ingénieur, ce tarif remplace celui de la salle (location comprise)', type: 'bool', full: true },
  {
    key: 'booking_mode',
    label: 'Réservation',
    type: 'select',
    options: [
      { value: 'slot', label: 'Réservation d’un créneau' },
      { value: 'request', label: 'Demande de devis / contact via WhatsApp' },
    ],
  },
  { key: 'cta_label', label: 'Texte du bouton (si demande)', type: 'text', hint: 'ex. Nous contacter' },
  { key: 'equipment_included', label: 'Matériel compris dans la location', type: 'textarea' },
  { key: 'image_url', label: 'Image', type: 'media', folder: 'services' },
  { key: 'is_active', label: 'Active', type: 'bool' },
  { key: 'is_demo', label: 'Donnée de démonstration', type: 'bool' },
];

export default function ServicesAdmin({ me }: { me: AdminMe }) {
  const s = useAdminSettings();
  const currency = s?.currency ?? 'EUR';
  const services = useLoad<Service[]>('/api/admin/content/services');
  const [serviceId, setServiceId] = useState<string | null>(null);
  const current = services.data?.find((x) => x.id === serviceId) ?? services.data?.[0];

  return (
    <div className="space-y-8">
      <PageHeader title="Prestations" />
      <Panel title="Prestations et tarifs">
        <EntityEditor
          table="services"
          fields={SERVICE_FIELDS}
          defaults={{ pricing_type: 'hourly', price: 500, min_duration: 60, max_duration: 240, engineer_mode: 'none', engineer_hourly_price: 0, engineer_replaces_price: false, booking_mode: 'slot', tier_min_duration: null, tier_price: null, is_active: true, is_demo: false, description: '' }}
          title={(r) => String(r.name)}
          subtitle={(r) =>
            r.pricing_type === 'quote'
              ? `Sur devis${r.booking_mode === 'request' ? ' · demande via WhatsApp' : ''}`
              : `${formatPrice(Number(r.price), currency)} ${r.pricing_type === 'hourly' ? '/ h' : 'forfait'}${r.tier_price != null ? ` · ${formatPrice(Number(r.tier_price), currency)} / h dès ${formatDuration(Number(r.tier_min_duration))}` : ''} · ${formatDuration(Number(r.min_duration))} – ${formatDuration(Number(r.max_duration))}`
          }
          thumb={(r) => r.image_url as string | null}
          storage={me.storage}
          addLabel="Nouvelle prestation"
        />
      </Panel>

      <Panel title="Options par prestation">
        <div className="scrollbar-none -mx-1 mb-4 flex gap-1 overflow-x-auto px-1">
          {services.data?.map((sv) => (
            <button key={sv.id} type="button" onClick={() => setServiceId(sv.id)} className={cn('label shrink-0 border px-3 py-2', current?.id === sv.id ? 'border-bone bg-bone text-ink' : 'border-line text-mist')}>
              {sv.name}
            </button>
          ))}
        </div>
        {current && (
          <EntityEditor
            key={current.id}
            table="service_options"
            filter={(r) => r.service_id === current.id}
            fields={[
              { key: 'service_id', label: 'Prestation', type: 'select', options: (services.data ?? []).map((x) => ({ value: x.id, label: x.name })) },
              { key: 'name', label: 'Nom', type: 'text', required: true },
              { key: 'description', label: 'Description', type: 'textarea' },
              { key: 'price', label: 'Prix', type: 'number', step: '0.01' },
              { key: 'pricing_type', label: 'Facturation', type: 'select', options: [{ value: 'fixed', label: 'Montant fixe' }, { value: 'hourly', label: 'Par heure' }] },
              { key: 'is_active', label: 'Active', type: 'bool' },
            ]}
            defaults={{ service_id: current.id, pricing_type: 'fixed', price: 10, is_active: true, description: '' }}
            title={(r) => String(r.name)}
            subtitle={(r) => `${formatPrice(Number(r.price), currency)}${r.pricing_type === 'hourly' ? ' / h' : ''}`}
            storage={me.storage}
            addLabel="Nouvelle option"
          />
        )}
      </Panel>
    </div>
  );
}
