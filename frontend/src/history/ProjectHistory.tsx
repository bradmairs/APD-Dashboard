import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  AmendmentCategory,
  AmendmentInput,
  AmendmentRow,
  TimelineEvent,
  createAmendment,
  deleteAmendment,
  getAmendments,
  getTimeline,
  updateAmendment,
} from "./historyApi";
import ProjectTimelineView from "./ProjectTimelineView";
import TrimRef from "../components/TrimRef";
import { formatCurrency, formatDate } from "../format";
import { STATUS_LABELS } from "../statusMeta";
import { useConfirm } from "../confirm/ConfirmContext";
import DateInput from "../components/DateInput";
import { Icon } from "../components/icons";

// The project's History tab: a timeline of everything dated on it, and its
// key amendments — budget, contract, schedule, people and status changes,
// both recorded automatically and entered by hand (e.g. a Project Amendment
// Advice).

const CATEGORY_LABELS: Record<AmendmentCategory, string> = {
  BUDGET: "Budget",
  CONTRACT: "Contract",
  SCHEDULE: "Schedule",
  SCOPE: "Scope",
  PEOPLE: "People",
  STATUS: "Status",
  OTHER: "Other",
};

const CATEGORY_COLORS: Record<AmendmentCategory, string> = {
  BUDGET: "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300",
  CONTRACT: "bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-300",
  SCHEDULE: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300",
  SCOPE: "bg-teal-100 text-teal-800 dark:bg-teal-900/40 dark:text-teal-300",
  PEOPLE: "bg-pink-100 text-pink-800 dark:bg-pink-900/40 dark:text-pink-300",
  STATUS: "bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-200",
  OTHER: "bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-300",
};

const SOURCE_LABELS: Record<AmendmentRow["source"], string> = {
  manual: "Recorded by hand",
  recorded: "Picked up from an edit",
  variation: "Approved variation",
  eot: "Approved EOT",
};

function showValue(row: AmendmentRow, value: string | null): string {
  if (value === null || value === "") return "—";
  if (row.money && !Number.isNaN(Number(value))) return formatCurrency(value);
  if (row.isDate && /^\d{4}-\d{2}-\d{2}/.test(value)) return formatDate(value);
  if (row.title === "Project status") return STATUS_LABELS[value as keyof typeof STATUS_LABELS] ?? value;
  return value;
}

const card = "bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 shadow-sm p-4";
const input =
  "w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm";

export default function ProjectHistory({ projectId, readOnly }: { projectId: string; readOnly: boolean }) {
  const confirm = useConfirm();
  const [timeline, setTimeline] = useState<TimelineEvent[] | null>(null);
  const [amendments, setAmendments] = useState<AmendmentRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState<AmendmentCategory | "ALL">("ALL");
  const [onlyManual, setOnlyManual] = useState(false);
  const [editing, setEditing] = useState<AmendmentRow | "new" | null>(null);

  const load = useCallback(async () => {
    try {
      const [t, a] = await Promise.all([getTimeline(projectId), getAmendments(projectId)]);
      setTimeline(t);
      setAmendments(a);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [projectId]);

  useEffect(() => {
    load();
  }, [load]);

  const shown = useMemo(
    () =>
      (amendments ?? []).filter(
        (a) => (category === "ALL" || a.category === category) && (!onlyManual || a.source === "manual")
      ),
    [amendments, category, onlyManual]
  );

  async function remove(row: AmendmentRow) {
    if (!(await confirm(`Delete the amendment "${row.title}"?`))) return;
    await deleteAmendment(row.id);
    await load();
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-400 text-sm rounded p-3">{error}</div>
      )}

      <section id="project-timeline" className={card}>
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">Project Timeline</h2>
        {timeline === null ? (
          <p className="text-sm text-slate-500">Loading…</p>
        ) : (
          <ProjectTimelineView projectId={projectId} events={timeline} />
        )}
      </section>

      <section id="project-amendments" className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Project Amendments</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Budget, contract, schedule and people changes — picked up automatically when the project or a contract is
              edited, plus approved variations and EOTs, and any you record by hand.
            </p>
          </div>
          {!readOnly && (
            <button data-edit
              onClick={() => setEditing("new")}
              className="px-3 py-1.5 text-sm rounded bg-blue-600 text-white hover:bg-blue-700"
            >
              + Record amendment
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 mb-3">
          {(["ALL", ...Object.keys(CATEGORY_LABELS)] as (AmendmentCategory | "ALL")[]).map((c) => {
            const n = c === "ALL" ? amendments?.length ?? 0 : (amendments ?? []).filter((a) => a.category === c).length;
            if (c !== "ALL" && n === 0) return null;
            return (
              <button
                key={c}
                onClick={() => setCategory(c)}
                className={`px-2.5 py-1 text-xs rounded-full border ${
                  category === c
                    ? "bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900"
                    : "border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300"
                }`}
              >
                {c === "ALL" ? "All" : CATEGORY_LABELS[c]} {n}
              </button>
            );
          })}
          <label className="ml-auto flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
            <input type="checkbox" checked={onlyManual} onChange={(e) => setOnlyManual(e.target.checked)} />
            Recorded by hand only
          </label>
        </div>

        {amendments === null ? (
          <p className="text-sm text-slate-500">Loading…</p>
        ) : shown.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            No amendments yet. Changes to the budget, approved completion target, project manager, contract values and so
            on will appear here as they're made.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-700">
                  <th className="py-2 pr-3 font-medium">Date</th>
                  <th className="py-2 pr-3 font-medium">Type</th>
                  <th className="py-2 pr-3 font-medium">Change</th>
                  <th className="py-2 pr-3 font-medium">From</th>
                  <th className="py-2 pr-3 font-medium">To</th>
                  <th className="py-2 pr-3 font-medium">Reason / approval</th>
                  <th className="py-2 pr-3 font-medium">By</th>
                  <th className="py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                {shown.map((a) => (
                  <tr key={`${a.source}-${a.id}`} className="align-top">
                    <td className="py-2 pr-3 whitespace-nowrap text-slate-600 dark:text-slate-300">{formatDate(a.date)}</td>
                    <td className="py-2 pr-3">
                      <span className={`text-xs px-2 py-0.5 rounded-full ${CATEGORY_COLORS[a.category] ?? CATEGORY_COLORS.OTHER}`}>
                        {CATEGORY_LABELS[a.category] ?? a.category}
                      </span>
                    </td>
                    <td className="py-2 pr-3 text-slate-900 dark:text-slate-100">
                      {a.title}
                      <div className="text-xs text-slate-400">{SOURCE_LABELS[a.source]}</div>
                    </td>
                    <td className="py-2 pr-3 text-slate-600 dark:text-slate-300">{showValue(a, a.previousValue)}</td>
                    <td className="py-2 pr-3 font-medium text-slate-900 dark:text-slate-100">{showValue(a, a.newValue)}</td>
                    <td className="py-2 pr-3 text-slate-600 dark:text-slate-300 max-w-xs">
                      {a.reason && <div>{a.reason}</div>}
                      {a.approvalRef && (
                        <div className="text-xs">
                          <TrimRef value={a.approvalRef} />
                        </div>
                      )}
                      {!a.reason && !a.approvalRef && "—"}
                    </td>
                    <td className="py-2 pr-3 whitespace-nowrap text-slate-600 dark:text-slate-300">{a.by || "—"}</td>
                    <td className="py-2 whitespace-nowrap">
                      {a.source === "manual" && !readOnly && (
                        <span className="flex gap-1">
                          <button onClick={() => setEditing(a)} className="icon-btn" title="Edit" aria-label={`Edit ${a.title}`}>
                            <Icon name="edit" className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => remove(a)}
                            className="icon-btn hover:!text-red-600 dark:hover:!text-red-400"
                            title="Delete"
                            aria-label={`Delete ${a.title}`}
                          >
                            <Icon name="trash" className="w-4 h-4" />
                          </button>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {editing && (
        <AmendmentForm
          row={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSave={async (data) => {
            if (editing === "new") await createAmendment(projectId, data);
            else await updateAmendment(editing.id, data, editing);
            setEditing(null);
            await load();
          }}
        />
      )}
    </div>
  );
}

function AmendmentForm({
  row,
  onClose,
  onSave,
}: {
  row: AmendmentRow | null;
  onClose: () => void;
  onSave: (data: AmendmentInput) => Promise<void>;
}) {
  const [category, setCategory] = useState<AmendmentCategory>(row?.category ?? "BUDGET");
  const [title, setTitle] = useState(row?.title ?? "");
  const [effectiveDate, setEffectiveDate] = useState((row?.date ?? new Date().toISOString()).slice(0, 10));
  const [previousValue, setPreviousValue] = useState(row?.previousValue ?? "");
  const [newValue, setNewValue] = useState(row?.newValue ?? "");
  const [reason, setReason] = useState(row?.reason ?? "");
  const [approvalRef, setApprovalRef] = useState(row?.approvalRef ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onSave({
        category,
        title: title.trim(),
        effectiveDate: new Date(effectiveDate).toISOString(),
        previousValue: previousValue.trim() || null,
        newValue: newValue.trim() || null,
        reason: reason.trim() || null,
        approvalRef: approvalRef.trim() || null,
      });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-navy-800/40 backdrop-blur-[2px] flex justify-end z-50 animate-fade-in">
      <div role="dialog" aria-modal="true" className="bg-white dark:bg-slate-900 shadow-xl w-full max-w-xl h-full overflow-y-auto animate-slide-in-right border-l border-slate-200 dark:border-slate-800">
        <form onSubmit={submit} className="p-6 space-y-4">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {row ? "Edit Amendment" : "Record Amendment"}
          </h2>
          {error && <div className="bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-400 text-sm rounded p-2">{error}</div>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block text-sm">
              <span className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Type</span>
              <select value={category} onChange={(e) => setCategory(e.target.value as AmendmentCategory)} className={input}>
                {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </label>
            <label className="block text-sm">
              <span className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Effective date</span>
              <DateInput required value={effectiveDate} onChange={(e) => setEffectiveDate(e.target.value)} className={input} />
            </label>
          </div>
          <label className="block text-sm">
            <span className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Change</span>
            <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Budget increase after concept design" className={input} />
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block text-sm">
              <span className="block font-medium text-slate-700 dark:text-slate-300 mb-1">From</span>
              <input value={previousValue} onChange={(e) => setPreviousValue(e.target.value)} placeholder="e.g. $3,195,000" className={input} />
            </label>
            <label className="block text-sm">
              <span className="block font-medium text-slate-700 dark:text-slate-300 mb-1">To</span>
              <input value={newValue} onChange={(e) => setNewValue(e.target.value)} placeholder="e.g. $5,162,007" className={input} />
            </label>
          </div>
          <label className="block text-sm">
            <span className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Reason</span>
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} className={input} />
          </label>
          <label className="block text-sm">
            <span className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Approval DOC reference</span>
            <input value={approvalRef} onChange={(e) => setApprovalRef(e.target.value)} placeholder="e.g. Project Amendment Advice DOC25/1831" className={input} />
          </label>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={onClose} className="px-4 py-2 text-sm rounded border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-sm rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50">
              {saving ? "Saving…" : "Save"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
