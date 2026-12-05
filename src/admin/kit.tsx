// Petits composants partagés de l'administration.
import { createContext, useCallback, useContext, useEffect, useRef, useState, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { AlertTriangle, CheckCircle2, ImageUp, LoaderCircle, RotateCw } from 'lucide-react';
import { STATUS_LABELS } from '@shared/status';
import type { BookingStatus } from '@shared/types';
import { api, ApiError } from '../lib/api';
import { cn } from '../lib/utils';
import { Button } from '../components/ui';

export const STATUS_STYLES: Record<BookingStatus, { badge: string; block: string }> = {
  pending: { badge: 'border-warning/40 bg-warning/10 text-warning', block: 'border-l-warning bg-warning/15 text-bone' },
  confirmed: { badge: 'border-success/40 bg-success/10 text-success', block: 'border-l-success bg-success/15 text-bone' },
  rejected: { badge: 'border-danger/40 bg-danger/10 text-danger', block: 'border-l-danger bg-danger/10 text-mist line-through' },
  cancelled: { badge: 'border-line-strong bg-graphite text-mist', block: 'border-l-smoke bg-graphite text-mist line-through' },
  completed: { badge: 'border-line-strong bg-coal text-bone', block: 'border-l-bone bg-coal text-mist' },
  expired: { badge: 'border-line bg-ink text-smoke', block: 'border-l-steel bg-ink text-smoke' },
};

export function StatusBadge({ status }: { status: BookingStatus }) {
  return <span className={cn('label inline-flex items-center border px-2 py-1 text-[0.6rem]', STATUS_STYLES[status].badge)}>{STATUS_LABELS[status]}</span>;
}

export function Panel({ title, actions, children, className }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn('border border-line bg-coal/40', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
          {title && <h2 className="label text-mist">{title}</h2>}
          {actions}
        </header>
      )}
      <div className="p-4 sm:p-5">{children}</div>
    </section>
  );
}

export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <h1 className="display-tight text-2xl uppercase sm:text-3xl">{title}</h1>
      {children}
    </div>
  );
}

export function Labeled({ label, hint, children, className }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={cn('block', className)}>
      <span className="label mb-1.5 flex justify-between gap-2 text-smoke">
        {label}
        {hint && <span className="normal-case tracking-normal">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

export const Input = (p: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cn('field py-2.5 text-sm', p.className)} />;
export const Textarea = (p: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...p} className={cn('field py-2.5 text-sm', p.className)} />;
export const Select = (p: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={cn('field py-2.5 text-sm', p.className)} />;

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="relative inline-flex cursor-pointer items-center gap-3 text-sm">
      <input type="checkbox" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className={cn('relative h-6 w-11 shrink-0 border transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-accent', checked ? 'border-accent bg-accent/25' : 'border-line-strong bg-ink')} aria-hidden>
        <span className={cn('absolute top-0.5 size-[1.125rem] transition-all', checked ? 'left-[1.375rem] bg-accent' : 'left-0.5 bg-smoke')} />
      </span>
      {label}
    </label>
  );
}

// -----------------------------------------------------------------------------
// Chargement de données
// -----------------------------------------------------------------------------
export function useLoad<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    api<T>(path)
      .then((d) => !cancelled && setData(d))
      .catch((e: Error) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [path, n]);
  const reload = useCallback(() => setN((x) => x + 1), []);
  return { data, error, loading, reload, setData };
}

export function DataState({ loading, error, onRetry }: { loading: boolean; error: string | null; onRetry?: () => void }) {
  if (error)
    return (
      <div className="flex items-center gap-3 border border-danger/40 bg-danger/10 px-4 py-3 text-sm">
        <AlertTriangle className="size-4 text-danger" /> {error}
        {onRetry && (
          <button type="button" onClick={onRetry} className="ml-auto inline-flex items-center gap-1 underline">
            <RotateCw className="size-3.5" /> Réessayer
          </button>
        )}
      </div>
    );
  if (loading) return <LoaderCircle className="size-5 animate-spin text-mist" aria-label="Chargement" />;
  return null;
}

// -----------------------------------------------------------------------------
// Notifications d'interface (toasts)
// -----------------------------------------------------------------------------
type Toast = { id: number; kind: 'ok' | 'error'; text: string };
const ToastCtx = createContext<(kind: Toast['kind'], text: string) => void>(() => undefined);
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const id = useRef(0);
  const push = useCallback((kind: Toast['kind'], text: string) => {
    const t = { id: ++id.current, kind, text };
    setToasts((all) => [...all, t]);
    window.setTimeout(() => setToasts((all) => all.filter((x) => x.id !== t.id)), 4500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-4 bottom-20 z-[200] flex flex-col items-end gap-2 lg:bottom-6" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={cn('pointer-events-auto flex max-w-sm items-start gap-2 border px-4 py-3 text-sm shadow-2xl', t.kind === 'ok' ? 'border-success/40 bg-coal' : 'border-danger/50 bg-coal')}>
            {t.kind === 'ok' ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" /> : <AlertTriangle className="mt-0.5 size-4 shrink-0 text-danger" />}
            {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/** Exécute une action API avec retour visuel. */
export function useAction() {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const run = useCallback(
    async <T,>(key: string, fn: () => Promise<T>, success?: string): Promise<T | null> => {
      setBusy(key);
      try {
        const r = await fn();
        if (success) toast('ok', success);
        return r;
      } catch (e) {
        toast('error', e instanceof ApiError ? e.message : String((e as Error).message ?? e));
        return null;
      } finally {
        setBusy(null);
      }
    },
    [toast],
  );
  return { busy, run };
}

// -----------------------------------------------------------------------------
// Téléversement d'image : conversion WebP + redimensionnement dans le navigateur
// -----------------------------------------------------------------------------
async function toWebp(file: File, maxSize = 2400, quality = 0.82): Promise<Blob> {
  if (!file.type.startsWith('image/') || file.type === 'image/gif') return file;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/webp', quality));
  return blob && blob.size < file.size ? blob : file;
}

export async function uploadFile(file: File, folder: string): Promise<string> {
  const isVideo = file.type.startsWith('video/');
  const body = new FormData();
  const blob = isVideo ? file : await toWebp(file);
  body.append('file', blob, blob === file ? file.name : file.name.replace(/\.\w+$/, '.webp'));
  body.append('folder', folder);
  const r = await api<{ url: string }>('/api/admin/uploads', { method: 'POST', body });
  return r.url;
}

/** Champ URL d'image avec bouton de téléversement et aperçu. */
export function MediaField({ label, value, onChange, folder, accept = 'image/*', storage }: { label: string; value: string | null; onChange: (v: string | null) => void; folder: string; accept?: string; storage: boolean }) {
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const isVideo = accept.startsWith('video');
  return (
    <div>
      <span className="label mb-1.5 block text-smoke">{label}</span>
      <div className="flex gap-3">
        {value && !isVideo && <img src={value} alt="" className="size-[46px] shrink-0 border border-line object-cover" />}
        <Input value={value ?? ''} placeholder="https://… ou /images/…" onChange={(e) => onChange(e.target.value || null)} />
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          className="hidden"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            setBusy(true);
            try {
              onChange(await uploadFile(f, folder));
              toast('ok', 'Fichier téléversé');
            } catch (err) {
              toast('error', (err as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        />
        <Button variant="outline" size="sm" className="h-[46px] shrink-0" onClick={() => inputRef.current?.click()} disabled={!storage || busy} loading={busy} title={storage ? 'Téléverser' : 'Supabase Storage non configuré'}>
          {!busy && <ImageUp className="size-4" />}
          <span className="hidden sm:inline">Téléverser</span>
        </Button>
      </div>
    </div>
  );
}
