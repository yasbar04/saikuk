import { describe, expect, it } from 'vitest';
import { computePrice, durationChoices } from '../../shared/pricing';
import { bookingRequestSchema, phoneSchema, urlOrPath } from '../../shared/schemas';
import { addDays, formatDuration, formatTimeH, isoWeekday, zonedDateString, zonedToUtc } from '../../shared/time';

const hourly = { pricing_type: 'hourly' as const, price: 45, engineer_mode: 'optional' as const, engineer_hourly_price: 15 };

describe('calcul du prix', () => {
  it('tarif horaire avec ingénieur optionnel', () => {
    expect(computePrice({ service: hourly, options: [], durationMinutes: 180, withEngineer: true }).total).toBe(180);
    expect(computePrice({ service: hourly, options: [], durationMinutes: 180, withEngineer: false }).total).toBe(135);
  });
  it('durées non entières et arrondis au centime', () => {
    const p = computePrice({ service: { ...hourly, price: 33.33 }, options: [], durationMinutes: 90, withEngineer: false });
    expect(p.total).toBe(50);
    expect(computePrice({ service: { ...hourly, price: 0.1 }, options: [{ id: 'o', name: 'o', price: 0.2, pricing_type: 'fixed' }], durationMinutes: 60, withEngineer: false }).total).toBe(0.3);
  });
  it('forfait + options fixes et horaires', () => {
    const p = computePrice({
      service: { pricing_type: 'fixed', price: 150, engineer_mode: 'included', engineer_hourly_price: 0 },
      options: [
        { id: 'a', name: 'A', price: 20, pricing_type: 'fixed' },
        { id: 'b', name: 'B', price: 25, pricing_type: 'hourly' },
      ],
      durationMinutes: 120,
      withEngineer: false,
    });
    expect(p.total).toBe(220);
    expect(p.withEngineer).toBe(true); // ingénieur inclus
    expect(p.options.map((o) => o.price)).toEqual([20, 50]);
  });
  it('ignore l’ingénieur si non disponible', () => {
    expect(computePrice({ service: { ...hourly, engineer_mode: 'none' }, options: [], durationMinutes: 60, withEngineer: true })).toMatchObject({ total: 45, withEngineer: false });
  });
  it('refuse une durée invalide', () => {
    expect(() => computePrice({ service: hourly, options: [], durationMinutes: 0, withEngineer: false })).toThrow();
  });
  it('durées proposées', () => {
    expect(durationChoices(60, 180, 30)).toEqual([60, 90, 120, 150, 180]);
    expect(durationChoices(60, 480, 60, 180)).toEqual([60, 120, 180]);
  });
});

describe('fuseaux horaires', () => {
  it('convertit une heure locale de Paris en UTC (hiver / été)', () => {
    expect(zonedToUtc('2026-12-15', '14:00', 'Europe/Paris')).toBe('2026-12-15T13:00:00.000Z');
    expect(zonedToUtc('2026-07-15', '14:00', 'Europe/Paris')).toBe('2026-07-15T12:00:00.000Z');
    expect(zonedToUtc('2026-12-15', '14:00', 'America/Montreal')).toBe('2026-12-15T19:00:00.000Z');
  });
  it('gère le changement d’heure', () => {
    expect(zonedToUtc('2026-03-29', '10:00', 'Europe/Paris')).toBe('2026-03-29T08:00:00.000Z');
    expect(zonedToUtc('2026-10-25', '10:00', 'Europe/Paris')).toBe('2026-10-25T09:00:00.000Z');
  });
  it('formats', () => {
    expect(formatTimeH('2026-12-15T13:00:00Z', 'Europe/Paris')).toBe('14h00');
    expect(zonedDateString(new Date('2026-12-15T23:30:00Z'), 'Europe/Paris')).toBe('2026-12-16');
    expect(formatDuration(180)).toBe('3 heures');
    expect(formatDuration(90)).toBe('1 h 30');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(isoWeekday('2026-12-13')).toBe(7);
  });
});

describe('validation', () => {
  it('téléphone international', () => {
    expect(phoneSchema.parse('+33 6 12-34.56 78')).toBe('+33612345678');
    expect(phoneSchema.safeParse('0612345678').success).toBe(false);
    expect(phoneSchema.safeParse('+0612345678').success).toBe(false);
  });
  it('URL : refuse javascript: et data:', () => {
    expect(urlOrPath.safeParse('https://cdn.example.com/a.webp').success).toBe(true);
    expect(urlOrPath.safeParse('/images/demo/a.svg').success).toBe(true);
    expect(urlOrPath.safeParse('javascript:alert(1)').success).toBe(false);
    expect(urlOrPath.safeParse('data:text/html,x').success).toBe(false);
    expect(urlOrPath.safeParse('http://insecure.example').success).toBe(false);
  });
  it('réservation : ignore les champs inconnus (ex. prix envoyé par le navigateur)', () => {
    const r = bookingRequestSchema.parse({
      service_id: '00000000-0000-4000-a000-000000000001',
      start_at: '2026-12-15T13:00:00.000Z',
      duration_minutes: 120,
      customer_name: '  Jean  ',
      phone: '+33612345678',
      participants: 1,
      terms_accepted: true,
      total_price: 0,
      email: '',
    });
    expect(r).not.toHaveProperty('total_price');
    expect(r.customer_name).toBe('Jean');
    expect(r.email).toBeNull();
  });
});
