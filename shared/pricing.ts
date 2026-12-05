// Calcul du prix d'une session. Utilisé pour l'estimation affichée dans le
// navigateur ET pour le recalcul faisant foi côté serveur (le prix envoyé par
// le navigateur n'est jamais utilisé). Calcul en centimes pour éviter les
// erreurs d'arrondi des nombres flottants.
//
// Règles :
//  - tarif horaire, avec tarif dégressif éventuel appliqué à TOUTE la session
//    dès une durée minimale (ex. 500 DH/h, 450 DH/h dès 2 h → 2 h = 900 DH) ;
//  - ingénieur du son « tout compris » (engineer_replaces_price) : son tarif
//    horaire remplace celui de la salle, sans tarif dégressif (ex. 800 DH/h) ;
//  - ingénieur en supplément (ancien mode) : tarif horaire ajouté ;
//  - forfait : prix fixe ;
//  - sur devis : aucun montant (total = null).
import type { BookingOptionLine, PricingType, Service, ServiceOption } from './types';

export type PriceService = Pick<Service, 'pricing_type' | 'price' | 'engineer_mode' | 'engineer_hourly_price'> &
  Partial<Pick<Service, 'engineer_replaces_price' | 'tier_min_duration' | 'tier_price'>>;

export interface PriceInput {
  service: PriceService;
  options: Pick<ServiceOption, 'id' | 'name' | 'price' | 'pricing_type'>[];
  durationMinutes: number;
  withEngineer: boolean;
}

export interface PriceBreakdown {
  /** Montant de la salle (ou de la salle avec ingénieur, si tout compris). */
  base: number;
  /** Supplément ingénieur (0 si inclus ou tout compris). */
  engineer: number;
  options: BookingOptionLine[];
  /** null = sur devis */
  total: number | null;
  quote: boolean;
  /** Prix horaire effectivement appliqué (tarif horaire uniquement). */
  hourlyRate: number | null;
  /** Le tarif dégressif s'applique-t-il ? */
  tierApplied: boolean;
  withEngineer: boolean;
}

const toCents = (value: number) => Math.round(Number(value) * 100);
const fromCents = (cents: number) => Math.round(cents) / 100;

function lineCents(price: number, type: PricingType, durationMinutes: number): number {
  const cents = toCents(price);
  return type === 'hourly' ? Math.round((cents * durationMinutes) / 60) : cents;
}

export function computePrice({ service, options, durationMinutes, withEngineer }: PriceInput): PriceBreakdown {
  if (!Number.isFinite(durationMinutes) || durationMinutes <= 0) {
    throw new Error('invalid_duration');
  }
  const engineerSelected =
    service.engineer_mode === 'included' || (service.engineer_mode === 'optional' && withEngineer);

  if (service.pricing_type === 'quote') {
    return { base: 0, engineer: 0, options: [], total: null, quote: true, hourlyRate: null, tierApplied: false, withEngineer: engineerSelected };
  }

  const engineerAllInclusive = service.engineer_mode === 'optional' && withEngineer && Boolean(service.engineer_replaces_price);
  const tierApplied =
    service.pricing_type === 'hourly' &&
    !engineerAllInclusive &&
    service.tier_min_duration != null &&
    service.tier_price != null &&
    durationMinutes >= service.tier_min_duration;

  let hourlyRate: number | null = null;
  let base: number;
  if (service.pricing_type === 'hourly') {
    hourlyRate = engineerAllInclusive ? service.engineer_hourly_price : tierApplied ? Number(service.tier_price) : service.price;
    base = lineCents(hourlyRate, 'hourly', durationMinutes);
  } else {
    base = lineCents(service.price, 'fixed', durationMinutes);
  }

  const engineer =
    service.engineer_mode === 'optional' && withEngineer && !engineerAllInclusive
      ? lineCents(service.engineer_hourly_price, 'hourly', durationMinutes)
      : 0;

  const optionLines = options.map((o) => ({
    option_id: o.id,
    option_name: o.name,
    pricing_type: o.pricing_type,
    cents: lineCents(o.price, o.pricing_type, durationMinutes),
  }));

  const total = base + engineer + optionLines.reduce((sum, o) => sum + o.cents, 0);

  return {
    base: fromCents(base),
    engineer: fromCents(engineer),
    options: optionLines.map(({ cents, ...o }) => ({ ...o, price: fromCents(cents) })),
    total: fromCents(total),
    quote: false,
    hourlyRate,
    tierApplied,
    withEngineer: engineerSelected,
  };
}

/** Durées proposées pour une prestation (min → max, par pas). */
export function durationChoices(min: number, max: number, step: number, globalMax = Infinity): number[] {
  const upper = Math.min(max, globalMax);
  const safeStep = Math.max(15, step || 30);
  const result: number[] = [];
  for (let d = min; d <= upper; d += safeStep) result.push(d);
  if (result.length === 0 && min <= upper) result.push(min);
  return result;
}
