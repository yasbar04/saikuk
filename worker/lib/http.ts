import type { z } from 'zod';
import { ERROR_MESSAGES } from '../../shared/status';
import { businessErrorCode } from './db';

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message?: string,
    public details?: unknown,
  ) {
    super(message ?? ERROR_MESSAGES[code] ?? code);
  }
}

export function json(data: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  headers.set('content-type', 'application/json; charset=utf-8');
  if (!headers.has('cache-control')) headers.set('cache-control', 'no-store');
  return new Response(JSON.stringify(data), { ...init, headers });
}

export function errorResponse(err: unknown): Response {
  if (err instanceof HttpError) {
    return json({ error: err.code, message: err.message, details: err.details }, { status: err.status });
  }
  const business = businessErrorCode(err);
  if (business) {
    const status = business === 'booking_not_found' ? 404 : 409;
    return json({ error: business, message: ERROR_MESSAGES[business] ?? business }, { status });
  }
  const code = (err as { code?: string })?.code;
  if (code === '23514' || code === '22P02' || code === '23502') {
    return json({ error: 'validation_error', message: ERROR_MESSAGES.validation_error }, { status: 400 });
  }
  console.error('[api] erreur inattendue', err);
  return json({ error: 'server_error', message: ERROR_MESSAGES.server_error }, { status: 500 });
}

export async function readJson(request: Request, maxBytes = 64 * 1024): Promise<unknown> {
  const length = Number(request.headers.get('content-length') ?? 0);
  if (length > maxBytes) throw new HttpError(413, 'validation_error', 'Requête trop volumineuse');
  const text = await request.text();
  if (text.length > maxBytes) throw new HttpError(413, 'validation_error', 'Requête trop volumineuse');
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    throw new HttpError(400, 'validation_error', 'JSON invalide');
  }
}

export function parse<S extends z.ZodType>(schema: S, data: unknown): z.output<S> {
  const result = schema.safeParse(data);
  if (!result.success) {
    const details = result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    throw new HttpError(400, 'validation_error', details[0]?.message ?? ERROR_MESSAGES.validation_error, details);
  }
  return result.data;
}

export function clientIp(request: Request): string {
  return request.headers.get('cf-connecting-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0] ?? 'local';
}

/** Comparaison en temps constant (évite les attaques temporelles sur les secrets). */
export function safeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  const len = Math.max(x.length, y.length);
  for (let i = 0; i < len; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

export const digits = (v: string | null | undefined) => (v ?? '').replace(/\D/g, '');
