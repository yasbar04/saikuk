// Éditeur générique (liste + formulaire) pour les tables de contenu.
import { useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from 'lucide-react';
import { Modal } from '../components/Modal';
import { Button } from '../components/ui';
import { api } from '../lib/api';
import { cn } from '../lib/utils';
import { DataState, Input, Labeled, MediaField, Select, Switch, Textarea, useAction, useLoad } from './kit';

export type FieldDef =
  | { key: string; label: string; type: 'text' | 'textarea' | 'number' | 'url'; hint?: string; required?: boolean; full?: boolean; step?: string }
  | { key: string; label: string; type: 'select'; options: { value: string; label: string }[]; hint?: string; full?: boolean }
  | { key: string; label: string; type: 'bool'; full?: boolean }
  | { key: string; label: string; type: 'media'; folder: string; accept?: string; full?: boolean };

type Row = Record<string, unknown> & { id: string };

interface Props {
  table: string;
  fields: FieldDef[];
  defaults: Record<string, unknown>;
  title: (row: Row) => ReactNode;
  subtitle?: (row: Row) => ReactNode;
  thumb?: (row: Row) => string | null | undefined;
  storage: boolean;
  addLabel: string;
  filter?: (row: Row) => boolean;
  extra?: (row: Row) => ReactNode;
}

export function EntityEditor({ table, fields, defaults, title, subtitle, thumb, storage, addLabel, filter, extra }: Props) {
  const list = useLoad<Row[]>(`/api/admin/content/${table}`);
  const [editing, setEditing] = useState<Row | 'new' | null>(null);
  const { busy, run } = useAction();
  const rows = (list.data ?? []).filter(filter ?? (() => true));

  async function patch(row: Row, data: Record<string, unknown>, msg?: string) {
    const r = await run(`${row.id}`, () => api(`/api/admin/content/${table}/${row.id}`, { method: 'PATCH', json: data }), msg);
    if (r) list.reload();
  }

  async function move(index: number, dir: -1 | 1) {
    const a = rows[index];
    const b = rows[index + dir];
    if (!a || !b) return;
    const ao = Number(a.display_order ?? index);
    const bo = Number(b.display_order ?? index + dir);
    await run('move', async () => {
      await api(`/api/admin/content/${table}/${a.id}`, { method: 'PATCH', json: { display_order: bo === ao ? ao + dir : bo } });
      await api(`/api/admin/content/${table}/${b.id}`, { method: 'PATCH', json: { display_order: ao } });
    });
    list.reload();
  }

  return (
    <div>
      <div className="mb-3 flex justify-end">
        <Button size="sm" onClick={() => setEditing('new')}>
          <Plus className="size-4" /> {addLabel}
        </Button>
      </div>
      <DataState loading={list.loading && !list.data} error={list.error} onRetry={list.reload} />
      {list.data && rows.length === 0 && <p className="py-6 text-center text-sm text-smoke">Aucun élément.</p>}
      <ul className="divide-y divide-line border border-line">
        {rows.map((row, i) => (
          <li key={row.id} className={cn('flex items-center gap-3 p-3', row.is_active === false && 'opacity-55')}>
            {thumb && (thumb(row) ? <img src={thumb(row)!} alt="" className="size-12 shrink-0 border border-line object-cover" /> : <span className="size-12 shrink-0 border border-line bg-coal" />)}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm">
                {title(row)}
                {row.is_demo === true && <span className="label ml-2 text-[0.55rem] text-warning">Démo</span>}
              </p>
              {subtitle && <p className="truncate text-xs text-smoke">{subtitle(row)}</p>}
              {extra?.(row)}
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {'is_active' in row && (
                <span className="hidden sm:block">
                  <Switch checked={row.is_active === true} onChange={(v) => patch(row, { is_active: v }, v ? 'Activé' : 'Désactivé')} label="" />
                </span>
              )}
              <IconBtn label="Monter" onClick={() => move(i, -1)} disabled={i === 0 || busy === 'move'}>
                <ArrowUp className="size-4" />
              </IconBtn>
              <IconBtn label="Descendre" onClick={() => move(i, 1)} disabled={i === rows.length - 1 || busy === 'move'}>
                <ArrowDown className="size-4" />
              </IconBtn>
              <IconBtn label="Modifier" onClick={() => setEditing(row)}>
                <Pencil className="size-4" />
              </IconBtn>
              <IconBtn
                label="Supprimer"
                danger
                onClick={async () => {
                  if (!window.confirm('Supprimer définitivement cet élément ?')) return;
                  if (await run('del', () => api(`/api/admin/content/${table}/${row.id}`, { method: 'DELETE' }), 'Élément supprimé')) list.reload();
                }}
              >
                <Trash2 className="size-4" />
              </IconBtn>
            </div>
          </li>
        ))}
      </ul>

      <EntityForm
        open={editing !== null}
        row={editing === 'new' ? null : editing}
        fields={fields}
        defaults={{ ...defaults, display_order: (list.data?.length ?? 0) + 1 }}
        storage={storage}
        onClose={() => setEditing(null)}
        onSave={async (data) => {
          const isNew = editing === 'new';
          const r = await run(
            'save',
            () =>
              isNew
                ? api(`/api/admin/content/${table}`, { method: 'POST', json: data })
                : api(`/api/admin/content/${table}/${(editing as Row).id}`, { method: 'PATCH', json: data }),
            'Enregistré',
          );
          if (r) {
            setEditing(null);
            list.reload();
          }
        }}
        saving={busy === 'save'}
      />
    </div>
  );
}

function IconBtn({ label, onClick, children, disabled, danger }: { label: string; onClick: () => void; children: ReactNode; disabled?: boolean; danger?: boolean }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} disabled={disabled} className={cn('inline-flex size-9 items-center justify-center text-smoke transition-colors disabled:opacity-30', danger ? 'hover:text-danger' : 'hover:text-bone')}>
      {children}
    </button>
  );
}

function EntityForm({
  open,
  row,
  fields,
  defaults,
  storage,
  onClose,
  onSave,
  saving,
}: {
  open: boolean;
  row: Row | null;
  fields: FieldDef[];
  defaults: Record<string, unknown>;
  storage: boolean;
  onClose: () => void;
  onSave: (data: Record<string, unknown>) => void;
  saving: boolean;
}) {
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [key, setKey] = useState<string | null>(null);
  const currentKey = open ? (row?.id ?? 'new') : null;
  if (currentKey !== key) {
    setKey(currentKey);
    if (open) setValues(Object.fromEntries(fields.map((f) => [f.key, row ? row[f.key] : defaults[f.key]])));
  }
  const set = (k: string, v: unknown) => setValues((x) => ({ ...x, [k]: v }));

  return (
    <Modal open={open} onClose={onClose} title={row ? 'Modifier' : 'Ajouter'} variant="compact">
      <form
        className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6"
        onSubmit={(e) => {
          e.preventDefault();
          const data: Record<string, unknown> = {};
          for (const f of fields) {
            const v = values[f.key];
            data[f.key] = f.type === 'number' ? (v === '' || v == null ? null : Number(v)) : f.type === 'bool' ? Boolean(v) : v === '' ? null : v;
          }
          onSave(data);
        }}
      >
        {fields.map((f) => {
          const v = values[f.key];
          const cls = f.full || f.type === 'textarea' || f.type === 'media' ? 'sm:col-span-2' : '';
          if (f.type === 'bool')
            return (
              <div key={f.key} className={cn('flex items-end', cls)}>
                <Switch checked={Boolean(v)} onChange={(x) => set(f.key, x)} label={f.label} />
              </div>
            );
          if (f.type === 'media')
            return (
              <div key={f.key} className={cls}>
                <MediaField label={f.label} value={(v as string) ?? null} onChange={(x) => set(f.key, x)} folder={f.folder} accept={f.accept} storage={storage} />
              </div>
            );
          return (
            <Labeled key={f.key} label={f.label} hint={'hint' in f ? f.hint : undefined} className={cls}>
              {f.type === 'textarea' ? (
                <Textarea rows={3} value={(v as string) ?? ''} onChange={(e) => set(f.key, e.target.value)} />
              ) : f.type === 'select' ? (
                <Select value={(v as string) ?? ''} onChange={(e) => set(f.key, e.target.value)}>
                  {f.options.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </Select>
              ) : (
                <Input
                  type={f.type === 'number' ? 'number' : f.type === 'url' ? 'url' : 'text'}
                  step={f.type === 'number' ? (f.step ?? '1') : undefined}
                  required={f.required}
                  value={(v as string | number) ?? ''}
                  onChange={(e) => set(f.key, e.target.value)}
                />
              )}
            </Labeled>
          );
        })}
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button variant="outline" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" loading={saving}>
            Enregistrer
          </Button>
        </div>
      </form>
    </Modal>
  );
}
