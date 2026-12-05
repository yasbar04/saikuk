// Authentification administrateur : Supabase Auth (e-mail + mot de passe).
// Aucune inscription publique : les comptes sont créés dans le tableau de bord
// Supabase puis ajoutés à la table admin_users (voir docs/SUPABASE.md).
// En développement local sans Supabase, un jeton DEV_ADMIN_TOKEN est utilisé.
import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { setAdminTokenProvider } from '../lib/api';

const URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
export const supabaseConfigured = Boolean(URL && KEY);
export const devMode = import.meta.env.DEV && !supabaseConfigured;

let client: SupabaseClient | null = null;
export async function supabase(): Promise<SupabaseClient> {
  if (!client) {
    const { createClient } = await import('@supabase/supabase-js');
    client = createClient(URL!, KEY!, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  }
  return client;
}

const DEV_KEY = 'studio-dev-admin-token';

export function installTokenProvider() {
  setAdminTokenProvider(async () => {
    if (devMode) {
      try {
        return sessionStorage.getItem(DEV_KEY);
      } catch {
        return null;
      }
    }
    const { data } = await (await supabase()).auth.getSession();
    return data.session?.access_token ?? null;
  });
}

export async function currentSession(): Promise<Session | { dev: true } | null> {
  if (devMode) {
    try {
      return sessionStorage.getItem(DEV_KEY) ? { dev: true } : null;
    } catch {
      return null;
    }
  }
  if (!supabaseConfigured) return null;
  const { data } = await (await supabase()).auth.getSession();
  return data.session;
}

export async function signIn(email: string, password: string): Promise<void> {
  if (devMode) {
    sessionStorage.setItem(DEV_KEY, password);
    return;
  }
  const { error } = await (await supabase()).auth.signInWithPassword({ email, password });
  if (error) throw new Error(error.message === 'Invalid login credentials' ? 'Identifiants incorrects.' : error.message);
}

export async function signOut(): Promise<void> {
  if (devMode) {
    sessionStorage.removeItem(DEV_KEY);
    return;
  }
  await (await supabase()).auth.signOut();
}

export async function sendPasswordReset(email: string): Promise<void> {
  const { error } = await (await supabase()).auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/admin` });
  if (error) throw new Error(error.message);
}

export async function updatePassword(password: string): Promise<void> {
  const { error } = await (await supabase()).auth.updateUser({ password });
  if (error) throw new Error(error.message);
}
