import { FormEvent, useEffect, useState } from "react";
import { getApprovalLimits, getUserOptions, saveApprovalLimits } from "../api";
import { ApprovalLimits, UserOption } from "../types";

interface Row {
  userId: string;
  limit: string;
  any: boolean;
}
const toRows = (l: ApprovalLimits): Row[] => l.people.map((p) => ({ userId: p.id, limit: p.limit === null ? "" : String(p.limit), any: p.limit === null }));

// Admin settings → Approval limits: who can approve variations of what value.
export default function ApprovalLimitSettings() {
  const [users, setUsers] = useState<UserOption[]>([]);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    Promise.all([getUserOptions(), getApprovalLimits()])
      .then(([u, l]) => {
        setUsers(u);
        setRows(toRows(l));
      })
      .catch((e) => setMessage({ ok: false, text: e instanceof Error ? e.message : "Couldn't load" }));
  }, []);

  const change = (i: number, part: Partial<Row>) => {
    setMessage(null);
    setRows(rows!.map((r, n) => (n === i ? { ...r, ...part } : r)));
  };

  async function save(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const saved = await saveApprovalLimits(rows!.map((r) => ({ userId: r.userId, limit: r.any ? null : Number(r.limit) })));
      setRows(toRows(saved));
      setMessage({ ok: true, text: saved.on ? "Saved." : "Saved. Limits are off." });
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : "Couldn't save" });
    } finally {
      setSaving(false);
    }
  }

  const input = "rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 px-3 py-1.5 text-sm disabled:opacity-50";
  const button = "px-3 py-1.5 text-sm rounded-lg border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50";
  return (
    <section className="card p-5" aria-labelledby="limits-heading">
      <h2 id="limits-heading" className="text-base font-semibold text-slate-900 dark:text-slate-100">Variation approval limits</h2>
      <p className="text-sm text-slate-600 dark:text-slate-300 mt-1 max-w-xl">
        Who can approve a variation, and up to what value. A request goes to the person with the smallest limit that covers it, and
        nobody can approve above their own limit. With no one listed, limits are off and anyone can approve.
      </p>
      {rows && (
        <form onSubmit={save} className="mt-4 space-y-3">
          {rows.map((r, i) => (
            <div key={i} className="flex flex-wrap items-center gap-3">
              <select required value={r.userId} onChange={(e) => change(i, { userId: e.target.value })} aria-label="Person" className={`${input} w-52`}>
                <option value="">Choose a person…</option>
                {users.filter((u) => u.id === r.userId || !rows.some((x) => x.userId === u.id)).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
              <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                up to $
                <input type="number" min="1" step="any" required={!r.any} disabled={r.any} value={r.limit} onChange={(e) => change(i, { limit: e.target.value })} aria-label="Limit in dollars" className={`${input} w-32`} />
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                <input type="checkbox" checked={r.any} onChange={(e) => change(i, { any: e.target.checked })} /> Any amount
              </label>
              <button type="button" onClick={() => { setMessage(null); setRows(rows.filter((_, n) => n !== i)); }} className="text-sm text-red-700 dark:text-red-400 hover:underline">Remove</button>
            </div>
          ))}
          {rows.length > 0 && !rows.some((r) => r.any) && (
            <p className="text-sm text-amber-800 dark:text-amber-300">No one can approve a variation above the largest limit. Give at least one person “Any amount”.</p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => { setMessage(null); setRows([...rows, { userId: "", limit: "", any: false }]); }} className={button}>Add a person</button>
            <button type="submit" disabled={saving} className={button}>{saving ? "Saving…" : "Save limits"}</button>
          </div>
        </form>
      )}
      {message && <p role={message.ok ? "status" : "alert"} className={`mt-3 text-sm ${message.ok ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-400"}`}>{message.text}</p>}
    </section>
  );
}
