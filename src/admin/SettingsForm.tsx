import { useEffect, useState, type ReactNode } from 'react';
import { Button } from '../components/ui';
import { api } from '../lib/api';
import { Input, Labeled, MediaField, Select, Switch, Textarea, useAction } from './kit';
import { loadAdminSettings, useAdminSettings, type AllSettings } from './useAdminSettings';

export type SettingField =
  | { key: string; label: string; type: 'text' | 'textarea' | 'number' | 'color'; hint?: string; rows?: number; full?: boolean; nullable?: boolean }
  | { key: string; label: string; type: 'bool'; full?: boolean }
  | { key: string; label: string; type: 'select'; options: { value: string; label: string }[]; full?: boolean }
  | { key: string; label: string; type: 'media'; folder: string; accept?: string; full?: boolean };

/**
 * Formulaire d'un paramètre (site_settings.<settingKey>).
 * Pour les paramètres scalaires (devise, fuseau…), utiliser scalar=true.
 */
export function SettingsForm({
  settingKey,
  fields,
  storage,
  scalar,
  children,
  transform,
}: {
  settingKey: keyof AllSettings;
  fields: SettingField[];
  storage: boolean;
  scalar?: boolean;
  children?: (value: Record<string, unknown>, set: (k: string, v: unknown) => void) => ReactNode;
  transform?: (value: Record<string, unknown>) => unknown;
}) {
  const settings = useAdminSettings();
  const [value, setValue] = useState<Record<string, unknown> | null>(null);
  const [dirty, setDirty] = useState(false);
  const { busy, run } = useAction();

  useEffect(() => {
    if (!settings || dirty) return;
    const raw = settings[settingKey] as unknown;
    setValue(scalar ? { value: raw } : { ...((raw as Record<string, unknown>) ?? {}) });
  }, [settings, settingKey, scalar, dirty]);

  if (!value) return null;
  const set = (k: string, v: unknown) => {
    setValue((x) => ({ ...x, [k]: v }));
    setDirty(true);
  };

  return (
    <form
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const out: Record<string, unknown> = { ...value };
        for (const f of fields) {
          if (f.type === 'number') out[f.key] = Number(out[f.key]);
          if ((f.type === 'text' || f.type === 'textarea') && 'nullable' in f && f.nullable && out[f.key] === '') out[f.key] = null;
        }
        const body = transform ? transform(out) : scalar ? out.value : out;
        const r = await run('save', () => api(`/api/admin/settings/${String(settingKey)}`, { method: 'PUT', json: body }), 'Paramètres enregistrés');
        if (r) {
          setDirty(false);
          loadAdminSettings(true);
        }
      }}
    >
      {fields.map((f) => {
        const v = value[f.key];
        const full = f.full || f.type === 'textarea' || f.type === 'media' ? 'sm:col-span-2' : '';
        if (f.type === 'bool')
          return (
            <div key={f.key} className={full}>
              <Switch checked={Boolean(v)} onChange={(x) => set(f.key, x)} label={f.label} />
            </div>
          );
        if (f.type === 'media')
          return (
            <div key={f.key} className={full}>
              <MediaField label={f.label} value={(v as string) ?? null} onChange={(x) => set(f.key, x)} folder={f.folder} accept={f.accept} storage={storage} />
            </div>
          );
        return (
          <Labeled key={f.key} label={f.label} hint={'hint' in f ? f.hint : undefined} className={full}>
            {f.type === 'textarea' ? (
              <Textarea rows={'rows' in f ? (f.rows ?? 3) : 3} value={(v as string) ?? ''} onChange={(e) => set(f.key, e.target.value)} />
            ) : f.type === 'select' ? (
              <Select value={String(v ?? '')} onChange={(e) => set(f.key, e.target.value)}>
                {f.options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            ) : f.type === 'color' ? (
              <div className="flex gap-2">
                <input type="color" aria-label={f.label} value={(v as string) ?? '#ff4d1f'} onChange={(e) => set(f.key, e.target.value)} className="h-[46px] w-14 shrink-0 cursor-pointer border border-line bg-coal" />
                <Input value={(v as string) ?? ''} onChange={(e) => set(f.key, e.target.value)} />
              </div>
            ) : (
              <Input type={f.type === 'number' ? 'number' : 'text'} value={(v as string | number) ?? ''} onChange={(e) => set(f.key, e.target.value)} />
            )}
          </Labeled>
        );
      })}
      {children?.(value, set)}
      <div className="sm:col-span-2">
        <Button type="submit" size="sm" disabled={!dirty} loading={busy === 'save'}>
          Enregistrer
        </Button>
      </div>
    </form>
  );
}
