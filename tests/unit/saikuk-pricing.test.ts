// Tarifs Saikuk : vérification des exemples fournis par le studio.
import { describe, expect, it } from 'vitest';
import { computePrice, type PriceService } from '../../shared/pricing';
import { bookingRequestMessage, serviceRates, totalLabel } from '../../shared/offer';
import { formatPrice } from '../../shared/time';
import type { Service } from '../../shared/types';

const base = { engineer_hourly_price: 0, engineer_replaces_price: false, engineer_mode: 'none' as const, tier_min_duration: null, tier_price: null };
const studio: PriceService = { ...base, pricing_type: 'hourly', price: 500, tier_min_duration: 120, tier_price: 450, engineer_mode: 'optional', engineer_hourly_price: 800, engineer_replaces_price: true };
const djRoom: PriceService = { ...base, pricing_type: 'hourly', price: 250, tier_min_duration: 120, tier_price: 200 };
const bigSetup: PriceService = { ...base, pricing_type: 'hourly', price: 600, tier_min_duration: 120, tier_price: 500 };
const podcast: PriceService = { ...base, pricing_type: 'quote', price: 0 };
const total = (service: PriceService, hours: number, withEngineer = false) =>
  computePrice({ service, options: [], durationMinutes: hours * 60, withEngineer }).total;
const plain = (s: string) => s.replace(/[  ]/g, ' ');

describe('tarifs Saikuk (exemples du studio)', () => {
  it("studio d'enregistrement sans ingénieur : 500 DH puis 450 DH/h dès 2 h sur toute la session", () => {
    expect(total(studio, 1)).toBe(500);
    expect(total(studio, 2)).toBe(900);
    expect(total(studio, 3)).toBe(1350);
  });
  it('studio avec ingénieur : 800 DH/h au total, location comprise, sans dégressif', () => {
    expect(total(studio, 1, true)).toBe(800);
    expect(total(studio, 2, true)).toBe(1600);
    expect(total(studio, 3, true)).toBe(2400);
    const p = computePrice({ service: studio, options: [], durationMinutes: 120, withEngineer: true });
    expect(p).toMatchObject({ base: 1600, engineer: 0, hourlyRate: 800, tierApplied: false, withEngineer: true });
  });
  it('salle DJ : 250 DH puis 200 DH/h dès 2 h', () => {
    expect([total(djRoom, 1), total(djRoom, 2), total(djRoom, 3)]).toEqual([250, 400, 600]);
  });
  it('grand setup DJ : 600 DH puis 500 DH/h dès 2 h', () => {
    expect([total(bigSetup, 1), total(bigSetup, 2), total(bigSetup, 3)]).toEqual([600, 1000, 1500]);
  });
  it("l'option ingénieur est sans effet sur une salle qui ne la propose pas", () => {
    expect(total(djRoom, 2, true)).toBe(400);
  });
  it('prestations sur devis : aucun montant, jamais 0 DH', () => {
    const p = computePrice({ service: podcast, options: [], durationMinutes: 120, withEngineer: false });
    expect(p.total).toBeNull();
    expect(p.quote).toBe(true);
    expect(totalLabel(p.total, 'MAD')).toBe('Sur devis');
  });
});

describe('affichage en dirhams', () => {
  it('format « 1 350 DH »', () => {
    expect(plain(formatPrice(1350, 'MAD'))).toBe('1 350 DH');
    expect(plain(formatPrice(500, 'MAD'))).toBe('500 DH');
  });
  it('lignes de tarif des cartes', () => {
    const rates = serviceRates({ ...studio, booking_mode: 'slot' } as unknown as Service, 'MAD');
    expect(plain(rates.main)).toBe('500 DH');
    expect(rates.details.map(plain)).toEqual([
      '450 DH / h dès 2 heures, sur toute la session',
      'Avec ingénieur du son : 800 DH / h, location comprise',
    ]);
    expect(serviceRates(podcast as unknown as Service, 'MAD').main).toBe('Prix sur demande');
  });
});

describe('message WhatsApp prérempli', () => {
  it('récapitule prestation, date, heure, durée, ingénieur et total', () => {
    const msg = plain(
      bookingRequestMessage({
        studioName: 'Saikuk',
        serviceName: "Studio d'enregistrement",
        reference: 'SAIKUK-000012',
        startAt: '2026-12-15T13:00:00.000Z',
        endAt: '2026-12-15T15:00:00.000Z',
        durationMinutes: 120,
        engineerOffered: true,
        withEngineer: true,
        total: 1600,
        currency: 'MAD',
        customerName: 'Yassine',
        timezone: 'Africa/Casablanca',
      }),
    );
    expect(msg).toContain('demande de réservation (à confirmer par le studio)');
    expect(msg).toContain("• Prestation : Studio d'enregistrement");
    expect(msg).toContain('• Date : mardi 15 décembre 2026');
    expect(msg).toContain('• Heure : 14:00 – 16:00');
    expect(msg).toContain('• Durée : 2 heures');
    expect(msg).toContain('• Ingénieur du son : oui');
    expect(msg).toContain('• Total estimé : 1 600 DH (règlement au studio)');
    expect(msg).toContain('• Référence : SAIKUK-000012');
  });
  it('sur devis : pas de montant', () => {
    const msg = bookingRequestMessage({ studioName: 'Saikuk', serviceName: 'Plateau podcast', total: null, currency: 'MAD', timezone: 'Africa/Casablanca' });
    expect(msg).toContain('• Tarif : sur devis');
    expect(msg).not.toMatch(/DH/);
  });
});
