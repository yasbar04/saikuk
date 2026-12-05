import { lazy, Suspense, useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { CalendarDays, ClipboardList, Gauge, LayoutGrid, LogOut, Settings, SlidersHorizontal, ExternalLink } from 'lucide-react';
import { Logo } from '../components/Logo';
import { Button } from '../components/ui';
import { ApiError, api } from '../lib/api';
import { cn } from '../lib/utils';
import { currentSession, devMode, installTokenProvider, sendPasswordReset, signIn, signOut, supabase, supabaseConfigured, updatePassword } from './auth';
import { Input, Labeled, ToastProvider } from './kit';

const Dashboard = lazy(() => import('./Dashboard'));
const Bookings = lazy(() => import('./Bookings'));
const CalendarView = lazy(() => import('./CalendarView'));
const ServicesAdmin = lazy(() => import('./ServicesAdmin'));
const ContentAdmin = lazy(() => import('./ContentAdmin'));
const SettingsAdmin = lazy(() => import('./SettingsAdmin'));

export interface AdminMe {
  email: string;
  whatsapp: { live: boolean; template: boolean };
  storage: boolean;
  environment: string;
}

export type TabId = 'dashboard' | 'bookings' | 'calendar' | 'services' | 'content' | 'settings';
const TABS: { id: TabId; label: string; icon: ComponentType<{ className?: string }>; component: ComponentType<{ me: AdminMe }> }[] = [
  { id: 'dashboard', label: 'Tableau de bord', icon: Gauge, component: Dashboard },
  { id: 'bookings', label: 'Réservations', icon: ClipboardList, component: Bookings },
  { id: 'calendar', label: 'Calendrier', icon: CalendarDays, component: CalendarView },
  { id: 'services', label: 'Prestations', icon: SlidersHorizontal, component: ServicesAdmin },
  { id: 'content', label: 'Contenu', icon: LayoutGrid, component: ContentAdmin },
  { id: 'settings', label: 'Paramètres', icon: Settings, component: SettingsAdmin },
];

/** Navigation entre sections via ?tab= (une seule page /admin). */
export function navigate(tab: TabId, params: Record<string, string> = {}) {
  const url = new URL(window.location.href);
  url.search = new URLSearchParams({ tab, ...params }).toString();
  window.history.pushState({}, '', url);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

function useTab(): TabId {
  const read = () => {
    const p = new URLSearchParams(window.location.search);
    const t = p.get('tab') as TabId | null;
    if (!t && p.get('booking')) return 'bookings';
    return TABS.some((x) => x.id === t) ? (t as TabId) : 'dashboard';
  };
  const [tab, setTab] = useState<TabId>(read);
  useEffect(() => {
    const on = () => setTab(read());
    window.addEventListener('popstate', on);
    return () => window.removeEventListener('popstate', on);
  }, []);
  return tab;
}

export default function AdminApp() {
  const [state, setState] = useState<'loading' | 'out' | 'in' | 'recovery'>('loading');
  const [me, setMe] = useState<AdminMe | null>(null);
  const [denied, setDenied] = useState<string | null>(null);

  /** Vérifie la session auprès du serveur. Retourne un message d'erreur éventuel. */
  async function check(): Promise<string | null> {
    const session = await currentSession();
    if (!session) {
      setState('out');
      return null;
    }
    try {
      setMe(await api<AdminMe>('/api/admin/me'));
      setDenied(null);
      setState('in');
      return null;
    } catch (e) {
      const err = e as ApiError;
      const message =
        err.status === 403
          ? "Ce compte n'est pas autorisé à accéder à l'administration."
          : err.status === 401
            ? devMode
              ? 'Jeton de développement incorrect.'
              : 'Session invalide. Reconnectez-vous.'
            : err.message;
      setDenied(message);
      await signOut();
      setState('out');
      return message;
    }
  }

  useEffect(() => {
    installTokenProvider();
    check();
    if (supabaseConfigured) {
      supabase().then((c) =>
        c.auth.onAuthStateChange((event) => {
          if (event === 'PASSWORD_RECOVERY') setState('recovery');
          if (event === 'SIGNED_OUT') setState('out');
        }),
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (state === 'loading') return <div className="min-h-[100svh] bg-ink" />;
  if (state === 'recovery') return <RecoveryForm onDone={check} />;
  if (state === 'out' || !me) return <Login onSuccess={check} denied={denied} />;
  return (
    <ToastProvider>
      <Layout me={me} onSignOut={async () => (await signOut(), setState('out'))} />
    </ToastProvider>
  );
}

function Layout({ me, onSignOut }: { me: AdminMe; onSignOut: () => void }) {
  const tab = useTab();
  const Current = TABS.find((t) => t.id === tab)!.component;
  return (
    <div className="min-h-[100svh] bg-ink lg:grid lg:grid-cols-[240px_1fr]">
      <aside className="sticky top-0 hidden h-[100svh] flex-col border-r border-line bg-coal/40 p-5 lg:flex">
        <Logo name="Admin" />
        <nav className="mt-10 flex flex-col gap-1" aria-label="Administration">
          {TABS.map((t) => (
            <button key={t.id} type="button" onClick={() => navigate(t.id)} aria-current={tab === t.id ? 'page' : undefined} className={cn('flex items-center gap-3 px-3 py-2.5 text-left text-sm transition-colors', tab === t.id ? 'bg-graphite text-bone' : 'text-mist hover:bg-coal hover:text-bone')}>
              <t.icon className={cn('size-4', tab === t.id && 'text-accent')} />
              {t.label}
            </button>
          ))}
        </nav>
        <div className="mt-auto space-y-3 border-t border-line pt-5 text-xs text-smoke">
          <EnvBadges me={me} />
          <p className="truncate">{me.email}</p>
          <div className="flex gap-4">
            <a href="/" target="_blank" className="inline-flex items-center gap-1 hover:text-bone">
              <ExternalLink className="size-3.5" /> Voir le site
            </a>
            <button type="button" onClick={onSignOut} className="inline-flex items-center gap-1 hover:text-bone">
              <LogOut className="size-3.5" /> Déconnexion
            </button>
          </div>
        </div>
      </aside>

      {/* Barre supérieure mobile */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-ink/90 px-4 py-3 backdrop-blur lg:hidden">
        <Logo name="Admin" />
        <div className="flex items-center gap-1">
          <a href="/" target="_blank" className="inline-flex size-10 items-center justify-center text-mist" aria-label="Voir le site">
            <ExternalLink className="size-4" />
          </a>
          <button type="button" onClick={onSignOut} className="inline-flex size-10 items-center justify-center text-mist" aria-label="Déconnexion">
            <LogOut className="size-4" />
          </button>
        </div>
      </header>

      <main className="min-w-0 px-4 pb-28 pt-6 sm:px-6 lg:px-10 lg:pb-12 lg:pt-10">
        <div className="mb-6 lg:hidden">
          <EnvBadges me={me} />
        </div>
        <Suspense fallback={null}>
          <Current me={me} />
        </Suspense>
      </main>

      {/* Navigation inférieure mobile */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-6 border-t border-line bg-ink/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden" aria-label="Administration">
        {TABS.map((t) => (
          <button key={t.id} type="button" onClick={() => navigate(t.id)} aria-current={tab === t.id ? 'page' : undefined} className={cn('flex flex-col items-center gap-1 py-2.5 text-[0.6rem]', tab === t.id ? 'text-bone' : 'text-smoke')}>
            <t.icon className={cn('size-5', tab === t.id && 'text-accent')} />
            <span className="max-w-full truncate px-0.5">{t.label.split(' ')[0]}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}

function EnvBadges({ me }: { me: AdminMe }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {me.environment === 'development' && <span className="label border border-warning/40 px-2 py-1 text-[0.55rem] text-warning">Développement</span>}
      <span className={cn('label border px-2 py-1 text-[0.55rem]', me.whatsapp.live ? 'border-success/40 text-success' : 'border-warning/40 text-warning')} title={me.whatsapp.live ? 'Envois WhatsApp réels' : 'Mode simulation : aucun message réel envoyé'}>
        WhatsApp {me.whatsapp.live ? 'actif' : 'simulation'}
      </span>
    </div>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-[100svh] items-center justify-center bg-ink px-5">
      <div className="w-full max-w-sm">
        <Logo name="Administration" />
        <div className="mt-10">{children}</div>
      </div>
    </div>
  );
}

function Login({ onSuccess, denied }: { onSuccess: () => Promise<string | null>; denied: string | null }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(denied);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!supabaseConfigured && !devMode) {
    return (
      <Shell>
        <p className="text-sm text-mist">Supabase Auth n'est pas configuré (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY). Voir docs/SUPABASE.md.</p>
      </Shell>
    );
  }

  return (
    <Shell>
      <form
        className="space-y-5"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            await signIn(email, password);
            const problem = await onSuccess();
            if (problem) setError(problem);
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <h1 className="display-tight text-2xl uppercase">Connexion</h1>
        {devMode && <p className="border-l-2 border-warning pl-3 text-xs text-mist">Mode développement local : saisissez le jeton DEV_ADMIN_TOKEN de .dev.vars comme mot de passe.</p>}
        {!devMode && (
          <Labeled label="E-mail">
            <Input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </Labeled>
        )}
        <Labeled label={devMode ? 'Jeton de développement' : 'Mot de passe'}>
          <Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </Labeled>
        {error && <p className="text-sm text-danger" role="alert">{error}</p>}
        {info && <p className="text-sm text-success">{info}</p>}
        <Button type="submit" className="w-full" loading={busy}>
          Se connecter
        </Button>
        {!devMode && (
          <button
            type="button"
            className="text-xs text-smoke underline underline-offset-4 hover:text-bone"
            onClick={async () => {
              if (!email) return setError('Indiquez votre e-mail pour recevoir le lien.');
              try {
                await sendPasswordReset(email);
                setInfo('Si ce compte existe, un e-mail de réinitialisation a été envoyé.');
              } catch (err) {
                setError((err as Error).message);
              }
            }}
          >
            Mot de passe oublié
          </button>
        )}
      </form>
    </Shell>
  );
}

function RecoveryForm({ onDone }: { onDone: () => Promise<string | null> }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  return (
    <Shell>
      <form
        className="space-y-5"
        onSubmit={async (e) => {
          e.preventDefault();
          if (password.length < 10) return setError('10 caractères minimum.');
          try {
            await updatePassword(password);
            onDone();
          } catch (err) {
            setError((err as Error).message);
          }
        }}
      >
        <h1 className="display-tight text-2xl uppercase">Nouveau mot de passe</h1>
        <Labeled label="Mot de passe">
          <Input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Labeled>
        {error && <p className="text-sm text-danger">{error}</p>}
        <Button type="submit" className="w-full">
          Enregistrer
        </Button>
      </form>
    </Shell>
  );
}
