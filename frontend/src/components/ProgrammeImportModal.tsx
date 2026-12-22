import { useMemo, useState } from "react";
import { importMilestones } from "../api";
import { formatDate } from "../format";
import { ProgrammeRow, ProgrammeScope, ProgrammeTask, SAVE_AS_XML, compareProgramme, inScope, readProgrammeFile } from "../programmeImport";
import { Milestone } from "../types";

interface Props {
  projectId: string;
  milestones: Milestone[];
  onClose: () => void;
  onImported: (message: string) => void;
}

const SCOPES: [ProgrammeScope, string][] = [
  ["milestones", "Milestones only"],
  ["phases", "Milestones and main phases"],
  ["all", "Every task"],
];

const dates = (t: ProgrammeTask) => (t.start && t.start !== t.finish ? `${formatDate(t.start)} to ${formatDate(t.finish)}` : formatDate(t.finish));

// Fills in and updates a project's milestones from a Microsoft Project
// programme. Everything is listed first, and only what's ticked is changed.
export default function ProgrammeImportModal({ projectId, milestones, onClose, onImported }: Props) {
  const [tasks, setTasks] = useState<ProgrammeTask[] | null>(null);
  const [fileName, setFileName] = useState("");
  const [scope, setScope] = useState<ProgrammeScope>("milestones");
  const [unticked, setUnticked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const compared = useMemo(() => (tasks ? compareProgramme(tasks, milestones) : []), [tasks, milestones]);
  // What's already on the project is always listed, whatever it is in the programme.
  const rows = compared.filter((r) => r.existing || inScope(r.task, scope));
  const chosen = rows.filter((r) => r.state !== "same" && !unticked.has(r.task.key));
  const missing = tasks ? milestones.length - compared.filter((r) => r.existing).length : 0;

  async function choose(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    setTasks(null);
    try {
      const read = await readProgrammeFile(file);
      setTasks(read);
      setFileName(file.name);
      setUnticked(new Set());
      setScope(read.some((t) => t.milestone) ? "milestones" : read.some((t) => t.summary) ? "phases" : "all");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't read this file");
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const { added, updated } = await importMilestones(projectId, fileName, chosen.map((r) => r.send));
      onImported([added && `${added} milestone${added === 1 ? "" : "s"} added`, updated && `${updated} updated`].filter(Boolean).join(" and ") + " from the programme.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't import the milestones");
      setBusy(false);
    }
  }

  const toggle = (keys: string[], on: boolean) =>
    setUnticked((prev) => {
      const next = new Set(prev);
      for (const k of keys) on ? next.delete(k) : next.add(k);
      return next;
    });

  const group = (state: ProgrammeRow["state"], title: string) => {
    const list = rows.filter((r) => r.state === state);
    if (!list.length) return null;
    const keys = list.map((r) => r.task.key);
    const all = keys.every((k) => !unticked.has(k));
    return (
      <section key={state}>
        <div className="flex items-center justify-between gap-3 pt-4 pb-1">
          <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            {title} ({list.length})
          </h3>
          {state !== "same" && (
            <button type="button" onClick={() => toggle(keys, !all)} className="text-xs text-blue-600 dark:text-blue-400 hover:underline">
              {all ? "Untick all" : "Tick all"}
            </button>
          )}
        </div>
        <ul className="divide-y divide-slate-100 dark:divide-slate-700">
          {list.map((r) => (
            <li key={r.task.key} className="py-2">
              <label className="flex items-start gap-3">
                {state !== "same" && (
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={!unticked.has(r.task.key)}
                    onChange={(e) => toggle([r.task.key], e.target.checked)}
                    aria-label={`Include "${r.task.name}"`}
                  />
                )}
                <span className="min-w-0 text-sm text-slate-900 dark:text-slate-100">
                  {r.task.wbs && <span className="text-xs text-slate-500 dark:text-slate-400 mr-1.5">{r.task.wbs}</span>}
                  {r.existing?.taskActivity ?? r.task.name}
                  <span className="block text-xs text-slate-500 dark:text-slate-400">
                    {state === "update"
                      ? r.changes.map((c) => {
                          const show = (v: string) => (c.date ? formatDate(v) : v);
                          return `${c.label}: ${c.from ? `${show(c.from)} → ` : ""}${show(c.to)}`;
                        }).join(" · ")
                      : `${dates(r.task)}${r.task.percent ? ` · ${r.task.percent}% complete` : ""}`}
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      </section>
    );
  };

  return (
    <div className="fixed inset-0 bg-navy-800/40 backdrop-blur-[2px] flex items-center justify-center p-4 z-50 animate-fade-in">
      <div role="dialog" aria-modal="true" aria-label="Import a programme" className="bg-white dark:bg-slate-800 rounded-lg shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="p-6 pb-3 space-y-3">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Import a programme</h2>
          <input
            type="file"
            accept=".xml,.mpp"
            aria-label="Programme file"
            onChange={(e) => void choose(e.target.files?.[0])}
            className="w-full text-sm text-slate-700 dark:text-slate-300 file:mr-2 file:py-1.5 file:px-3 file:rounded file:border-0 file:text-sm file:bg-slate-100 dark:file:bg-slate-700 file:text-slate-700 dark:file:text-slate-300"
          />
          {error && <div role="alert" className="bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-400 text-sm rounded p-2">{error}</div>}
          {!tasks && !error && <p className="text-sm text-slate-600 dark:text-slate-300">{SAVE_AS_XML} You can check everything before it's added.</p>}
          {tasks && (
            <>
              <label className="flex flex-wrap items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
                Bring in
                <select value={scope} onChange={(e) => setScope(e.target.value as ProgrammeScope)} className="rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-2 py-1.5 text-sm">
                  {SCOPES.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label} ({tasks.filter((t) => inScope(t, value)).length})
                    </option>
                  ))}
                </select>
              </label>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Only what you tick is added or changed. Original dates you've already entered stay as they are, and nothing is removed
                {missing > 0 ? `: ${missing} of your milestones ${missing === 1 ? "isn't" : "aren't"} in this programme and won't change` : ""}.
              </p>
            </>
          )}
        </div>
        <div className="px-6 pb-3 overflow-y-auto">
          {group("update", "Already on the project: update")}
          {group("new", "New milestones")}
          {group("same", "Up to date")}
          {tasks && rows.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400 py-4">Nothing in this programme is marked as a milestone. Choose “Every task” to see it all.</p>}
        </div>
        <div className="p-4 border-t border-slate-100 dark:border-slate-700 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm rounded border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700">
            Cancel
          </button>
          <button type="button" onClick={() => void save()} disabled={busy || chosen.length === 0} className="px-4 py-2 text-sm rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50">
            {busy && tasks ? "Importing…" : chosen.length ? `Import ${chosen.length}` : "Import"}
          </button>
        </div>
      </div>
    </div>
  );
}
