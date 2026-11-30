import { useState } from "react";
import { Link } from "react-router-dom";
import { refreshGovernance, saveAuditCheck } from "./api";
import { Card, Meter, Pill, projectLink } from "./ui";
import { AuditCheck, GovernanceMeta, ProjectGovernance } from "./types";
import { formatDate } from "../format";

// The Auditing Checklist for one project: what the Project Workbook v7
// requires, checked against the project's records, with a link to fix
// each gap. Where the dashboard can't tell, mark a check done or not
// applicable with a note.

export default function AuditChecklist({ projectId, data, meta, readOnly }: { projectId: string; data: ProjectGovernance; meta: GovernanceMeta; readOnly?: boolean }) {
  const [todoOnly, setTodoOnly] = useState(false);
  const { checks, score } = data.audit;
  return (
    <Card
      id="audit"
      title="Auditing Checklist"
      subtitle="What the Project Workbook asks every project to keep, checked against this project's records. Click a gap to go where it's fixed."
      actions={
        <>
          <Meter done={score.done} total={score.total} label={`${score.percent}% complete`} />
          <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
            <input type="checkbox" checked={todoOnly} onChange={(e) => setTodoOnly(e.target.checked)} />
            Only show what's to do
          </label>
        </>
      }
    >
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {meta.auditGroups.map((g) => {
          const all = checks.filter((c) => c.group === g.key);
          const list = all.filter((c) => !todoOnly || c.state === "TODO");
          if (!list.length) return null;
          const counted = all.filter((c) => c.state !== "NA");
          const done = counted.filter((c) => c.state === "DONE").length;
          return (
            <div key={g.key} className="rounded-lg border border-slate-200 dark:border-slate-700">
              <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-slate-100 dark:border-slate-700/70">
                <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">{g.label}</h3>
                {counted.length ? (
                  <Pill tone={done === counted.length ? "green" : "amber"}>{done} of {counted.length}</Pill>
                ) : (
                  <Pill tone="slate">Not applicable yet</Pill>
                )}
              </div>
              <ul className="divide-y divide-slate-100 dark:divide-slate-700/70">
                {list.map((c) => (
                  <CheckRow key={c.key} check={c} projectId={projectId} readOnly={readOnly} />
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function CheckRow({ check: c, projectId, readOnly }: { check: AuditCheck; projectId: string; readOnly?: boolean }) {
  const [busy, setBusy] = useState(false);
  async function override(status: "DONE" | "NOT_APPLICABLE" | null) {
    let note: string | undefined;
    if (status) {
      const answer = window.prompt(status === "DONE" ? "Why is this done? (e.g. where the evidence is)" : "Why doesn't this apply to the project?");
      if (!answer || !answer.trim()) return;
      note = answer.trim();
    }
    setBusy(true);
    try {
      await saveAuditCheck(projectId, c.key, { status, note });
      await refreshGovernance(projectId);
    } finally {
      setBusy(false);
    }
  }
  const icon =
    c.state === "DONE" ? (
      <span className="w-5 h-5 rounded-full bg-emerald-600 text-white text-[11px] flex items-center justify-center">✓</span>
    ) : c.state === "NA" ? (
      <span className="w-5 h-5 rounded-full bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300 text-[11px] flex items-center justify-center">–</span>
    ) : (
      <span className="block w-5 h-5 rounded-full border-2 border-amber-500" />
    );
  return (
    <li className="px-3 py-2.5 flex items-start gap-2.5">
      <span className="mt-0.5 shrink-0 block" aria-label={c.state === "DONE" ? "Done" : c.state === "NA" ? "Not applicable" : "To do"} role="img">
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <div className={`text-sm ${c.state === "NA" ? "text-slate-500 dark:text-slate-400" : "text-slate-800 dark:text-slate-100"}`}>{c.label}</div>
        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          {c.override ? (
            <>
              Marked {c.override.status === "DONE" ? "done" : "not applicable"} by {c.override.by} on {formatDate(c.override.at)}: “{c.override.note}”
              {c.auto === "TODO" && <> · The records still show: {c.detail}</>}
            </>
          ) : (
            c.detail
          )}
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-1 mt-1 text-xs">
          <Link to={projectLink(projectId, c.tab, c.section)} className="text-blue-700 dark:text-blue-300 hover:underline">
            {c.state === "TODO" ? "Fix this →" : "View →"}
          </Link>
          {!readOnly && !c.override && c.state === "TODO" && (
            <>
              <button type="button" disabled={busy} onClick={() => override("DONE")} className="text-slate-600 dark:text-slate-300 hover:underline">Mark done…</button>
              <button type="button" disabled={busy} onClick={() => override("NOT_APPLICABLE")} className="text-slate-600 dark:text-slate-300 hover:underline">Not applicable…</button>
            </>
          )}
          {!readOnly && c.override && (
            <button type="button" disabled={busy} onClick={() => override(null)} className="text-slate-600 dark:text-slate-300 hover:underline">Undo</button>
          )}
        </div>
      </div>
    </li>
  );
}
