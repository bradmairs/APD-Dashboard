import { FormEvent, useEffect, useState } from "react";
import { getTenderDefaults, saveTenderDefaults } from "../api";
import { TenderDefaults } from "../types";
import { CriteriaEditor, fromCriterionRows, rowsTotal, toCriterionRows } from "../tender/dialogs";

// Admin settings → Tender defaults: what new tenders start from.
export default function TenderDefaultSettings() {
  const [months, setMonths] = useState("");
  const [rows, setRows] = useState<ReturnType<typeof toCriterionRows> | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const show = (d: TenderDefaults) => {
    setMonths(String(d.marketToAwardMonths));
    setRows(toCriterionRows(d.criteria));
  };
  useEffect(() => {
    getTenderDefaults()
      .then(show)
      .catch((e) => setMessage({ ok: false, text: e instanceof Error ? e.message : "Couldn't load" }));
  }, []);

  async function save(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      show(await saveTenderDefaults({ marketToAwardMonths: Number(months), criteria: fromCriterionRows(rows!) }));
      setMessage({ ok: true, text: "Saved." });
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : "Couldn't save" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="card p-5" aria-labelledby="tender-defaults-heading">
      <h2 id="tender-defaults-heading" className="text-base font-semibold text-slate-900 dark:text-slate-100">Tender defaults</h2>
      <p className="text-sm text-slate-600 dark:text-slate-300 mt-1 max-w-xl">
        What new tenders start from. Changing these leaves the criteria already set on a tender as they are.
      </p>
      {rows && (
        <form onSubmit={save} className="mt-4 space-y-4">
          <label className="flex flex-wrap items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
            Allow
            <input
              type="number"
              min={1}
              max={24}
              step={1}
              required
              aria-label="Months from going to market to award"
              value={months}
              onChange={(e) => setMonths(e.target.value)}
              className="w-20 rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 px-3 py-1.5 text-sm"
            />
            months from going to market to award
          </label>
          <div className="space-y-2">
            <h3 className="text-sm font-medium text-slate-800 dark:text-slate-200">Common set of evaluation criteria</h3>
            <CriteriaEditor rows={rows} setRows={setRows} />
          </div>
          <button
            type="submit"
            disabled={saving || rowsTotal(rows) !== 100}
            className="px-3 py-1.5 text-sm rounded-lg border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save tender defaults"}
          </button>
        </form>
      )}
      {message && <p role={message.ok ? "status" : "alert"} className={`mt-3 text-sm ${message.ok ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-400"}`}>{message.text}</p>}
    </section>
  );
}
