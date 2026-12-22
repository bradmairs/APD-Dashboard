import { useState } from "react";
import { ActionCandidate, ActionDestination, ActionImportItem, ActionImportPreview } from "../types";
import { formatDate } from "../format";
import { useAuth } from "../auth/AuthContext";
import DateInput from "./DateInput";
import { Icon } from "./icons";

interface Props {
  preview: ActionImportPreview;
  onConfirm: (actions: ActionImportItem[]) => Promise<void>;
  onClose: () => void;
}

interface Row {
  from: ActionCandidate;
  ticked: boolean;
  editing: boolean;
  action: string;
  owner: string;
  due: string; // yyyy-mm-dd or ""
  destination: ActionDestination;
  // For a row that repeats something on the project: change that, or add
  // this as another one.
  addAsNew: boolean;
}

type Group = "update" | ActionDestination | "same";

const FIELD =
  "w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-2 py-1.5 text-sm";

function groupOf(row: Row): Group {
  if (!row.addAsNew) {
    if (row.from.state === "update") return "update";
    if (row.from.state === "duplicate") return "same";
  }
  return row.destination;
}

function toItem(row: Row): ActionImportItem {
  const { from } = row;
  return {
    action: row.action.trim(),
    owner: row.owner.trim(),
    // The words are only worth keeping while there's no date.
    dueText: row.due ? "" : from.dueText,
    dueDate: row.due ? `${row.due}T00:00:00.000Z` : null,
    destination: row.destination,
    closed: from.state === "closed",
    ...(groupOf(row) === "update" && from.existing
      ? { update: { kind: from.existing.kind, id: from.existing.id, ...from.changes } }
      : {}),
  };
}

// What the minutes change about something already on the project.
function changeText(c: ActionCandidate): string {
  const parts = [
    c.changes?.status === "DONE" ? "Close it: the minutes mark it done" : null,
    c.changes?.status === "IN_PROGRESS" ? "Mark it in progress" : null,
    c.changes?.dueDate
      ? c.existing?.dueDate
        ? `Move the due date from ${formatDate(c.existing.dueDate)} to ${formatDate(c.changes.dueDate)}`
        : `Set the due date to ${formatDate(c.changes.dueDate)}`
      : null,
  ].filter(Boolean);
  return parts.join(" · ");
}

// Shown after minutes are attached to a meeting (or read again): what was
// found, compared with what's on the project, each with a tick box so
// nothing is added or changed until it's confirmed. The wording, owner, due
// date and where it goes can be corrected first.
export default function ActionImportReviewModal({ preview, onConfirm, onClose }: Props) {
  const { user } = useAuth();
  const [rows, setRows] = useState<Row[]>(() =>
    preview.candidates.map((c) => ({
      from: c,
      ticked: c.state === "new" || c.state === "update",
      editing: false,
      action: c.action,
      owner: c.owner,
      due: c.dueDate?.slice(0, 10) ?? "",
      destination: c.destination,
      addAsNew: false,
    }))
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const manager = preview.manager;

  const change = (i: number, changes: Partial<Row>) =>
    setRows((prev) => prev.map((r, j) => (j === i ? { ...r, ...changes } : r)));

  const chosen = rows.filter((r) => r.ticked && groupOf(r) !== "same" && r.action.trim());
  const selectable = rows.filter((r) => groupOf(r) !== "same");
  const allTicked = selectable.length > 0 && selectable.every((r) => r.ticked);
  const updates = chosen.filter((r) => groupOf(r) === "update").length;
  const adds = chosen.length - updates;

  async function confirm() {
    setSaving(true);
    setError(null);
    try {
      await onConfirm(chosen.map(toItem));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't add the actions");
      setSaving(false);
    }
  }

  const headings: [Group, string][] = [
    ["update", "Already on the project: update"],
    ["task", manager ? `New tasks for ${manager}` : "New tasks"],
    ["action", manager ? "New actions for others" : "New actions"],
    ["decision", "New decisions"],
  ];
  const same = rows.filter((r) => groupOf(r) === "same");

  return (
    <div className="fixed inset-0 bg-navy-800/40 backdrop-blur-[2px] flex items-center justify-center p-4 z-50 animate-fade-in">
      <div role="dialog" aria-modal="true" aria-label="Check the actions from the minutes" className="bg-white dark:bg-slate-800 rounded-lg shadow-xl w-full max-w-3xl max-h-[90vh] flex flex-col">
        <div className="p-6 pb-3 space-y-2">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Check the actions from the minutes
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Found {preview.found} item{preview.found === 1 ? "" : "s"} in{" "}
            <span className="font-medium">{preview.fileName}</span>. Only what you tick is added or changed.
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {manager
              ? `${manager}'s actions go to Tasks; everyone else's, and decisions, go to Actions & Decisions.`
              : "This project has no project manager set, so every action is listed for Actions & Decisions. Edit any that should be a task instead."}
          </p>
          {manager && user?.name !== manager && (
            <p className="text-xs text-amber-700 dark:text-amber-400">
              {manager} is this project's manager. Check with them if you're not sure which to add.
            </p>
          )}
          {error && (
            <div className="bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-400 text-sm rounded p-2">
              {error}
            </div>
          )}
        </div>

        <div className="px-6 pb-3 overflow-y-auto">
          {selectable.length > 0 && (
            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 py-2 border-b border-slate-100 dark:border-slate-700">
              <input
                type="checkbox"
                checked={allTicked}
                onChange={() => setRows((prev) => prev.map((r) => (groupOf(r) === "same" ? r : { ...r, ticked: !allTicked })))}
                className="h-4 w-4"
              />
              Tick all
            </label>
          )}
          {headings.map(([key, heading]) => {
            const group = rows.map((r, i) => ({ r, i })).filter(({ r }) => groupOf(r) === key);
            if (group.length === 0) return null;
            return (
              <section key={key} className="pt-3">
                <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {heading} <span className="tabular-nums">({group.length})</span>
                </h3>
                <ul className="divide-y divide-slate-100 dark:divide-slate-700">
                  {group.map(({ r, i }) => (
                    <li key={i} className="py-2.5 text-sm">
                      <div className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          checked={r.ticked}
                          onChange={() => change(i, { ticked: !r.ticked })}
                          aria-label={`Include "${r.action}"`}
                          className="h-4 w-4 mt-0.5 shrink-0"
                        />
                        {key === "update" ? (
                          <div className="min-w-0 flex-1">
                            <button type="button" onClick={() => change(i, { ticked: !r.ticked })} className="text-left text-slate-900 dark:text-slate-100">
                              {r.from.existing!.title}
                            </button>
                            <p className="text-xs font-medium text-blue-700 dark:text-blue-300 mt-0.5">{changeText(r.from)}</p>
                            {r.from.action !== r.from.existing!.title && (
                              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">In the minutes: {r.from.action}</p>
                            )}
                            <button
                              type="button"
                              onClick={() => change(i, { addAsNew: true, ticked: true })}
                              className="text-xs text-slate-500 dark:text-slate-400 hover:underline mt-0.5"
                            >
                              Not the same? Add it as a new one
                            </button>
                          </div>
                        ) : r.editing ? (
                          <div className="min-w-0 flex-1 space-y-2">
                            <textarea
                              value={r.action}
                              onChange={(e) => change(i, { action: e.target.value })}
                              rows={2}
                              autoFocus
                              aria-label="Wording"
                              className={FIELD}
                            />
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <select
                                value={r.destination}
                                onChange={(e) => change(i, { destination: e.target.value as ActionDestination })}
                                aria-label="Add to"
                                className={FIELD}
                              >
                                <option value="task">Task{manager ? ` for ${manager}` : ""}</option>
                                <option value="action">Action for someone</option>
                                <option value="decision">Decision</option>
                              </select>
                              <input
                                value={r.owner}
                                onChange={(e) => change(i, { owner: e.target.value })}
                                placeholder="Owner"
                                aria-label="Owner"
                                className={FIELD}
                              />
                              <DateInput
                                value={r.due}
                                onChange={(e) => change(i, { due: e.target.value })}
                                aria-label="Due date"
                                className={FIELD}
                              />
                            </div>
                          </div>
                        ) : (
                          <button type="button" onClick={() => change(i, { ticked: !r.ticked })} className="min-w-0 flex-1 text-left">
                            <span className="text-slate-900 dark:text-slate-100">{r.action}</span>
                            {key !== "decision" && (
                              <span className="block text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                {[
                                  key === "action" || (r.owner && r.owner !== manager) ? `Owner: ${r.owner || "not named"}` : null,
                                  r.due ? `Due ${formatDate(r.due)}` : r.from.dueText ? `Due: ${r.from.dueText}` : "No due date",
                                  r.from.state === "closed" ? "Marked done in the minutes" : null,
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </span>
                            )}
                          </button>
                        )}
                        {key !== "update" && (
                          <button
                            type="button"
                            onClick={() => change(i, { editing: !r.editing })}
                            className="icon-btn shrink-0"
                            title={r.editing ? "Done editing" : "Edit"}
                            aria-label={r.editing ? "Done editing" : `Edit "${r.action}"`}
                          >
                            <Icon name={r.editing ? "check" : "edit"} className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
          {same.length > 0 && (
            <details className="pt-3 text-sm" open={selectable.length === 0}>
              <summary className="cursor-pointer text-xs font-semibold text-slate-500 dark:text-slate-400">
                Already on the project, nothing to change ({same.length})
              </summary>
              <ul className="mt-1 space-y-1 text-xs text-slate-500 dark:text-slate-400 list-disc pl-5">
                {same.map((r, i) => (
                  <li key={i}>
                    {r.from.existing?.title ?? r.action}
                    {r.from.existing?.status === "DONE" && r.destination !== "decision" && " (done)"}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>

        <div className="p-6 pt-4 flex justify-end gap-3 border-t border-slate-100 dark:border-slate-700">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-4 py-2 text-sm rounded border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700"
          >
            {selectable.length === 0 ? "Close" : "Don't add any"}
          </button>
          {selectable.length > 0 && (
            <button
              type="button"
              onClick={confirm}
              disabled={saving || chosen.length === 0}
              className="px-4 py-2 text-sm rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {saving
                ? "Saving…"
                : [adds || !updates ? `Add ${adds}` : null, updates ? `${adds ? "update" : "Update"} ${updates}` : null]
                    .filter(Boolean)
                    .join(" and ")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
