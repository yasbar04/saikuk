import { ERROR_MESSAGES } from '@shared/status';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: { path: string; message: string }[],
  ) {
    super(message);
  }
}

type TokenProvider = () => Promise<string | null>;
let adminToken: TokenProvider | null = null;

/** Utilisé par l'espace admin pour joindre le jeton de session aux requêtes. */
export function setAdminTokenProvider(provider: TokenProvider | null) {
  adminToken = provider;
}

export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const headers = new Headers(init.headers);
  let body = init.body;
  if (init.json !== undefined) {
    headers.set('content-type', 'application/json');
    body = JSON.stringify(init.json);
  }
  if (path.startsWith('/api/admin/') && adminToken) {
    const token = await adminToken();
    if (token) headers.set('authorization', `Bearer ${token}`);
  }
  let res: Response;
  try {
    res = await fetch(path, { ...init, headers, body });
  } catch {
    throw new ApiError(0, 'network', 'Connexion impossible. Vérifiez votre réseau et réessayez.');
  }
  const text = await res.text();
  const data = text ? safeParse(text) : null;
  if (!res.ok) {
    const err = (data ?? {}) as { error?: string; message?: string; details?: { path: string; message: string }[] };
    const code = err.error ?? 'server_error';
    throw new ApiError(res.status, code, err.message ?? ERROR_MESSAGES[code] ?? ERROR_MESSAGES.server_error, err.details);
  }
  return data as T;
}

function safeParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
