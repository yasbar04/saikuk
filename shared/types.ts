// Types partagés entre le frontend (src/) et le backend (worker/).

export type BookingStatus = 'pending' | 'confirmed' | 'rejected' | 'cancelled' | 'completed' | 'expired';
export type PricingType = 'hourly' | 'fixed' | 'quote';
export type BookingMode = 'slot' | 'request';
export type EngineerMode = 'none' | 'optional' | 'included';
export type MediaType = 'spotify' | 'soundcloud' | 'youtube' | 'audio';

export interface ServiceOption {
  id: string;
  service_id: string;
  name: string;
  description: string;
  price: number;
  pricing_type: PricingType;
  is_active: boolean;
  display_order: number;
}

export interface Service {
  id: string;
  name: string;
  description: string;
  pricing_type: PricingType;
  price: number;
  min_duration: number;
  max_duration: number;
  engineer_mode: EngineerMode;
  engineer_hourly_price: number;
  /** Avec ingénieur, son tarif horaire remplace celui de la salle (location comprise). */
  engineer_replaces_price: boolean;
  /** Tarif dégressif : prix horaire appliqué à toute la session dès tier_min_duration minutes. */
  tier_min_duration: number | null;
  tier_price: number | null;
  /** slot : réservation d'un créneau ; request : demande de devis / contact via WhatsApp. */
  booking_mode: BookingMode;
  cta_label: string | null;
  equipment_included: string | null;
  image_url: string | null;
  is_active: boolean;
  is_demo: boolean;
  display_order: number;
  options: ServiceOption[];
}

export interface Equipment {
  id: string;
  category: string;
  name: string;
  brand: string | null;
  model: string | null;
  description: string | null;
  image_url: string | null;
  display_order: number;
  is_active: boolean;
  is_demo: boolean;
}

export interface GalleryItem {
  id: string;
  image_url: string;
  alt_text: string;
  category: string | null;
  display_order: number;
  is_active: boolean;
  is_demo: boolean;
}

export interface PortfolioItem {
  id: string;
  title: string;
  artist: string | null;
  description: string | null;
  media_url: string;
  media_type: MediaType;
  image_url: string | null;
  display_order: number;
  is_active: boolean;
}

export interface OpeningHour {
  day_of_week: number; // ISO : 1 = lundi … 7 = dimanche
  opening_time: string; // HH:MM
  closing_time: string; // HH:MM
  is_closed: boolean;
}

export interface SiteSettings {
  studio: { name: string; logo_url: string | null; tagline: string; description: string; city: string };
  hero: {
    title_line1: string;
    title_line2: string;
    text: string;
    image_url: string | null;
    image_mobile_url?: string | null;
    video_url: string | null;
    poster_url: string | null;
  };
  about: { title: string; intro: string; pillars: { title: string; text: string }[]; images: string[] };
  contact: {
    address: string;
    phone: string | null;
    email: string | null;
    whatsapp: string | null;
    instagram: string | null;
    tiktok: string | null;
    maps_query: string | null;
  };
  timezone: string;
  currency: string;
  locale: string;
  theme: { accent: string };
  sections: { portfolio_enabled: boolean };
  booking: {
    slot_step_minutes: number;
    duration_step_minutes: number;
    buffer_minutes: number;
    pending_expiry_minutes: number;
    min_notice_minutes: number;
    max_days_ahead: number;
    max_participants: number;
    max_duration_minutes: number;
    max_pending_per_phone: number;
    reference_prefix: string;
    default_country_code: string;
  };
  legal: { notice: string; privacy: string; terms: string };
  seo: { title: string; description: string; site_url: string; og_image: string | null };
}

export interface PrivateSettings {
  notifications: { customer_enabled: boolean };
  privacy: { retention_months: number };
}

export interface SiteData {
  settings: SiteSettings;
  services: Service[];
  equipment: Equipment[];
  gallery: GalleryItem[];
  portfolio: PortfolioItem[];
  opening_hours: OpeningHour[];
}

export interface Slot {
  start: string; // ISO UTC
  end: string;
}

export interface DayAvailability {
  date: string; // YYYY-MM-DD (fuseau du studio)
  slots: number;
}

export interface BookingCreated {
  reference: string;
  status: BookingStatus;
  start_at: string;
  end_at: string;
  total_price: number | null; // null = sur devis
  currency: string;
}

export interface BookingOptionLine {
  option_id: string | null;
  option_name: string;
  pricing_type: PricingType;
  price: number;
}

export interface AdminBooking {
  id: string;
  reference: string;
  service_id: string | null;
  service_name: string;
  customer_name: string;
  artist_name: string | null;
  phone: string | null;
  email: string | null;
  participants: number;
  project_description: string | null;
  start_at: string;
  end_at: string;
  duration_minutes: number;
  with_engineer: boolean;
  total_price: number;
  currency: string;
  /** Prestation sur devis : total_price n'est pas significatif. */
  quote_required?: boolean;
  status: BookingStatus;
  source: 'website' | 'admin';
  customer_whatsapp_consent: boolean;
  expires_at: string | null;
  admin_notes: string | null;
  created_at: string;
  updated_at: string;
  options?: BookingOptionLine[];
  history?: { from_status: BookingStatus | null; to_status: BookingStatus; actor: string; note: string | null; created_at: string }[];
  notifications?: NotificationLog[];
  owner_notification_status?: string | null;
}

export interface NotificationLog {
  id: string;
  booking_id: string | null;
  notification_type: string;
  recipient: string;
  provider_message_id: string | null;
  status: string;
  attempts: number;
  error_code: string | null;
  error_message: string | null;
  next_retry_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface BlockedSlot {
  id: string;
  start_at: string;
  end_at: string;
  reason: string | null;
  all_day: boolean;
}

export interface ApiError {
  error: string;
  message: string;
  details?: unknown;
}
