// Variables d'environnement et bindings du Worker.
// Les valeurs sensibles sont des SECRETS Cloudflare (wrangler secret put …)
// ou, en local, le fichier .dev.vars (jamais versionné).

export interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  ASSETS?: { fetch(request: Request | string): Promise<Response> };
  BOOKING_LIMITER?: RateLimiter;
  API_LIMITER?: RateLimiter;
  HYPERDRIVE?: { connectionString: string };

  ENVIRONMENT?: 'development' | 'production' | string;
  PUBLIC_SITE_URL?: string;
  ALLOWED_ORIGINS?: string;

  // Base de données (secret) — chaîne de connexion Supabase (pooler, port 6543)
  DATABASE_URL?: string;

  // Supabase Auth / Storage
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string; // clé publique (anon / publishable)
  SUPABASE_SERVICE_ROLE_KEY?: string; // secret — uniquement pour Storage

  // Cloudflare Turnstile
  TURNSTILE_SECRET_KEY?: string;

  // WhatsApp Business Cloud API (Meta)
  WHATSAPP_ENABLED?: string; // "true" pour envoyer réellement, sinon mode simulation
  WHATSAPP_ACCESS_TOKEN?: string;
  WHATSAPP_PHONE_NUMBER_ID?: string; // numéro EXPÉDITEUR (API)
  WHATSAPP_BUSINESS_ACCOUNT_ID?: string;
  WHATSAPP_ADMIN_PHONE_NUMBER?: string; // numéro DESTINATAIRE du propriétaire
  WHATSAPP_VERIFY_TOKEN?: string;
  WHATSAPP_API_VERSION?: string;
  META_APP_SECRET?: string;
  WHATSAPP_BOOKING_TEMPLATE_NAME?: string;
  WHATSAPP_TEMPLATE_LANGUAGE?: string;
  WHATSAPP_CUSTOMER_CONFIRMED_TEMPLATE?: string;
  WHATSAPP_CUSTOMER_REJECTED_TEMPLATE?: string;
  WHATSAPP_OWNER_ACK_ENABLED?: string; // "true" = message de confirmation au propriétaire après sa réponse (facturé par Meta)

  // Développement local uniquement (ignoré si ENVIRONMENT !== "development")
  DEV_ADMIN_TOKEN?: string;
}

export const isDev = (env: Env) => env.ENVIRONMENT === 'development';
