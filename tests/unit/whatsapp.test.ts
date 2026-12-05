import { describe, expect, it } from 'vitest';
import {
  buildCustomerPayload,
  buildOwnerPayload,
  classifyError,
  computeSignature,
  renderOwnerText,
  templateParam,
  verifySignature,
} from '../../worker/services/whatsapp';
import { parseOwnerAction } from '../../worker/webhooks/whatsapp';
import type { AdminBooking } from '../../shared/types';

const booking: AdminBooking = {
  id: '6f1c2b8e-2f43-4a51-9f1a-0d5d8d6f9a11',
  reference: 'STUDIO-000125',
  service_id: null,
  service_name: 'Enregistrement vocal',
  customer_name: 'Jean Dupont',
  artist_name: 'JD Music',
  phone: '+33612345678',
  email: null,
  participants: 2,
  project_description: "Enregistrement\nd'un single.",
  start_at: '2026-12-15T13:00:00.000Z',
  end_at: '2026-12-15T16:00:00.000Z',
  duration_minutes: 180,
  with_engineer: true,
  total_price: 180,
  currency: 'EUR',
  status: 'pending',
  source: 'website',
  customer_whatsapp_consent: true,
  expires_at: null,
  admin_notes: null,
  created_at: '2026-12-01T10:00:00.000Z',
  updated_at: '2026-12-01T10:00:00.000Z',
};
const ctx = { studioName: 'Studio', timezone: 'Europe/Paris', locale: 'fr-FR', adminUrl: 'https://www.nomdustudio.com/admin' };

describe('message propriétaire', () => {
  it('texte conforme au format attendu', () => {
    const text = renderOwnerText(booking, ctx);
    expect(text).toContain('🎙️ *NOUVELLE RÉSERVATION — STUDIO*');
    expect(text).toContain('Référence : STUDIO-000125');
    expect(text).toContain('📅 Date : 15 décembre 2026');
    expect(text).toContain('🕐 Horaire : 14h00 – 17h00');
    expect(text).toContain('⏱️ Durée : 3 heures');
    expect(text).toContain('🎚️ Ingénieur du son : Oui');
    expect(text).toMatch(/💰 Montant total : 180\s€/);
    expect(text).toContain('Statut : En attente de confirmation.');
    expect(text).toContain(`https://www.nomdustudio.com/admin?booking=${booking.id}`);
  });

  it('modèle : paramètres nettoyés (pas de retour à la ligne) et boutons', () => {
    const p = buildOwnerPayload({ WHATSAPP_ADMIN_PHONE_NUMBER: '+33 6 00 00 00 00', WHATSAPP_BOOKING_TEMPLATE_NAME: 'tpl' }, booking, ctx) as any;
    expect(p.to).toBe('33600000000');
    const project = p.template.components[0].parameters.find((x: any) => x.parameter_name === 'project');
    expect(project.text).toBe("Enregistrement d'un single.");
    expect(p.template.language.code).toBe('fr');
  });

  it('sans modèle : message texte (fenêtre de 24 h)', () => {
    const p = buildOwnerPayload({ WHATSAPP_ADMIN_PHONE_NUMBER: '+33600000000' }, booking, ctx) as any;
    expect(p.type).toBe('text');
  });

  it('paramètres vides ou trop longs', () => {
    expect(templateParam('')).toBe('—');
    expect(templateParam('a     b')).toBe('a   b');
    expect(templateParam('x'.repeat(300), 10)).toHaveLength(10);
  });
});

describe('message client', () => {
  it('désactivé si aucun modèle configuré', () => {
    expect(buildCustomerPayload({}, booking, ctx, 'customer_confirmed')).toBeNull();
  });
  it('modèle de confirmation', () => {
    const p = buildCustomerPayload({ WHATSAPP_CUSTOMER_CONFIRMED_TEMPLATE: 'ok_tpl' }, booking, ctx, 'customer_confirmed') as any;
    expect(p.to).toBe('33612345678');
    expect(p.template.name).toBe('ok_tpl');
  });
});

describe('signature des webhooks', () => {
  it('accepte uniquement la bonne signature HMAC-SHA256', async () => {
    const body = '{"a":1}';
    const sig = await computeSignature('secret', body);
    expect(sig).toMatch(/^[0-9a-f]{64}$/);
    expect(await verifySignature('secret', body, `sha256=${sig}`)).toBe(true);
    expect(await verifySignature('secret', body + ' ', `sha256=${sig}`)).toBe(false);
    expect(await verifySignature('other', body, `sha256=${sig}`)).toBe(false);
    expect(await verifySignature(undefined, body, `sha256=${sig}`)).toBe(false);
    expect(await verifySignature('secret', body, null)).toBe(false);
  });
});

describe('classification des erreurs Meta', () => {
  it('temporaires vs définitives', () => {
    expect(classifyError(500, undefined)).toBe(true);
    expect(classifyError(429, undefined)).toBe(true);
    expect(classifyError(400, '131016')).toBe(true);
    expect(classifyError(400, '130429')).toBe(true);
    expect(classifyError(401, '190')).toBe(false);
    expect(classifyError(400, '132001')).toBe(false);
  });
});

describe('réponses du propriétaire', () => {
  it('boutons de modèle, boutons interactifs et texte', () => {
    expect(parseOwnerAction({ id: '1', type: 'button', button: { payload: 'BOOKING_ACCEPT:abc' } })).toMatchObject({ kind: 'accept', bookingId: 'abc' });
    expect(parseOwnerAction({ id: '1', type: 'button', button: { payload: 'Refuser', text: 'Refuser' }, context: { id: 'wamid.1' } })).toMatchObject({ kind: 'reject', contextId: 'wamid.1' });
    expect(parseOwnerAction({ id: '1', type: 'interactive', interactive: { type: 'button_reply', button_reply: { id: 'BOOKING_REJECT:x' } } })).toMatchObject({ kind: 'reject', bookingId: 'x' });
    expect(parseOwnerAction({ id: '1', type: 'text', text: { body: 'Refuser studio-000125' } })).toEqual({ kind: 'reject', reference: 'STUDIO-000125' });
    expect(parseOwnerAction({ id: '1', type: 'text', text: { body: 'Bonjour' } })).toBeNull();
  });
});
