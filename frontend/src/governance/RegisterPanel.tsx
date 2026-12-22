import { FormEvent, ReactNode, useState } from "react";
import { createPortal } from "react-dom";
import EmptyState from "../components/EmptyState";
import { useConfirm } from "../confirm/ConfirmContext";
import { formatDate } from "../format";
import { createRegisterItem, deleteRegisterItem, refreshGovernance, RegisterPath, updateRegisterItem } from "./api";
import { Option } from "./types";

// A small register (quality plan, land dealings, benefits): a list of
// rows and a side drawer to add or edit one.

export type RegisterField =
  | { key: string; label: string; kind: "text" | "textarea" | "date"; required?: boolean; placeholder?: string; wide?: boolean }
  | { key: string; label: string; kind: "select"; options: Option[]; required?: boolean; wide?: boolean }
  | { key: string; label: string; kind: "suggest"; options: string[]; wide?: boolean };

interface Props<T extends { id: string }> {
  projectId: string;
  path: RegisterPath;
  title: string;
  intro?: ReactNode;
  icon: string;
  noun: string;
  items: T[];
  fields: RegisterField[];
  readOnly?: boolean;
  primary: (item: T) => ReactNode;
  secondary: (item: T) => ReactNode;
  badge: (item: T) => ReactNode;
}

const input = "w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm";

export default function RegisterPanel<T extends { id: string }>(props: Props<T>) {
  const { projectId, path, title, intro, icon, noun, items, fields, readOnly } = props;
  const [editing, setEditing] = useState<T | "new" | null>(null);
  const confirm = useConfirm();

  async function remove(item: T) {
    if (!(await confirm(`Delete this ${noun}? It stays in the recycle bin for 30 days.`))) return;
    await deleteRegisterItem(path, item.id);
    await refreshGovernance(projectId);
    setEditing(null);
  }

  return (
    <div className="bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 shadow-sm p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h2>
        {!readOnly && (
          <button data-edit onClick={() => setEditing("new")} className="px-3 py-1.5 text-sm rounded bg-blue-600 text-white hover:bg-blue-700">
            + New {noun[0].toUpperCase() + noun.slice(1)}
          </button>
        )}
      </div>
      {intro && <p className="text-xs text-slate-500 dark:text-slate-400 mb-3 -mt-1">{intro}</p>}
      {items.length === 0 ? (
        <EmptyState icon={icon} text={`No ${noun}s recorded yet.`} addLabel={readOnly ? undefined : `New ${noun}`} onAdd={readOnly ? undefined : () => setEditing("new")} />
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-700">
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => setEditing(item)}
                className="w-full text-left py-2.5 flex items-start justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-700/40 rounded px-1 -mx-1"
              >
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-slate-900 dark:text-slate-100">{props.primary(item)}</span>
                  <span className="block text-xs text-slate-500 dark:text-slate-400 mt-0.5">{props.secondary(item)}</span>
                </span>
                <span className="shrink-0">{props.badge(item)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <RegisterDrawer
          {...props}
          item={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onDelete={editing !== "new" && !readOnly ? () => remove(editing) : undefined}
        />
      )}
    </div>
  );
}

function RegisterDrawer<T extends { id: string }>({
  projectId, path, noun, fields, item, readOnly, onClose, onDelete,
}: Props<T> & { item: T | null; onClose: () => void; onDelete?: () => void }) {
  const [values, setValues] = useState<Record<string, string>>(() => {
    const r = (item ?? {}) as Record<string, unknown>;
    return Object.fromEntries(fields.map((f) => [f.key, typeof r[f.key] === "string" ? (f.kind === "date" ? String(r[f.key]).slice(0, 10) : String(r[f.key])) : ""]));
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const data = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v.trim() ? v.trim() : null]));
      if (item) await updateRegisterItem(path, item.id, data, item);
      else await createRegisterItem(projectId, path, data);
      await refreshGovernance(projectId);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save");
    } finally {
      setSaving(false);
    }
  }

  return createPortal(
    <div className="fixed inset-0 bg-navy-800/40 backdrop-blur-[2px] flex justify-end z-50 animate-fade-in" onMouseDown={onClose}>
      <div role="dialog" aria-modal="true" aria-label={`${item ? "Edit" : "New"} ${noun}`} onMouseDown={(e) => e.stopPropagation()}
        className="bg-white dark:bg-slate-900 shadow-xl w-full max-w-xl h-full overflow-y-auto animate-slide-in-right border-l border-slate-200 dark:border-slate-800">
        <form onSubmit={submit} className="p-6 space-y-4">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{item ? "Edit" : "New"} {noun}</h2>
          {error && <div className="bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-400 text-sm rounded p-2">{error}</div>}
          <fieldset disabled={readOnly} className="min-w-0 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {fields.map((f) => {
              const id = `reg-${f.key}`;
              const v = values[f.key] ?? "";
              const set = (x: string) => setValues((s) => ({ ...s, [f.key]: x }));
              const wide = f.kind === "textarea" || f.wide;
              return (
                <div key={f.key} className={`min-w-0 ${wide ? "sm:col-span-2" : ""}`}>
                  <label htmlFor={id} className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {f.label}
                    {"required" in f && f.required && <span className="text-red-600"> *</span>}
                  </label>
                  {f.kind === "select" ? (
                    <select id={id} value={v} onChange={(e) => set(e.target.value)} className={input}>
                      {!f.required && <option value="">—</option>}
                      {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  ) : f.kind === "textarea" ? (
                    <textarea id={id} rows={3} required={f.required} value={v} onChange={(e) => set(e.target.value)} placeholder={f.placeholder} className={input} />
                  ) : f.kind === "suggest" ? (
                    <>
                      <input id={id} list={`${id}-list`} value={v} onChange={(e) => set(e.target.value)} className={input} />
                      <datalist id={`${id}-list`}>{f.options.map((o) => <option key={o} value={o} />)}</datalist>
                    </>
                  ) : (
                    <input id={id} type={f.kind === "date" ? "date" : "text"} required={f.required} value={v} onChange={(e) => set(e.target.value)} placeholder={f.placeholder} className={input} />
                  )}
                </div>
              );
            })}
          </fieldset>
          <div className="flex items-center justify-between gap-3 pt-2">
            {onDelete ? (
              <button type="button" onClick={onDelete} className="text-sm text-red-600 hover:underline">Delete</button>
            ) : <span />}
            <div className="flex gap-3">
              <button type="button" onClick={onClose} className="px-4 py-2 text-sm rounded border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700">
                {readOnly ? "Close" : "Cancel"}
              </button>
              {!readOnly && (
                <button type="submit" disabled={saving} className="px-4 py-2 text-sm rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50">
                  {saving ? "Saving…" : "Save"}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}

export function StatusPill({ tone, children }: { tone: "green" | "amber" | "red" | "slate" | "blue"; children: ReactNode }) {
  const cls = {
    green: "bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/30",
    amber: "bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/30",
    red: "bg-red-50 text-red-800 ring-red-200 dark:bg-red-500/10 dark:text-red-300 dark:ring-red-500/30",
    slate: "bg-slate-100 text-slate-700 ring-slate-200 dark:bg-slate-700/50 dark:text-slate-300 dark:ring-slate-600",
    blue: "bg-blue-50 text-blue-800 ring-blue-200 dark:bg-blue-600/10 dark:text-blue-300 dark:ring-blue-500/30",
  }[tone];
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset whitespace-nowrap ${cls}`}>{children}</span>;
}

export const fmtDate = (v: string | null | undefined) => (v ? formatDate(v) : "—");
