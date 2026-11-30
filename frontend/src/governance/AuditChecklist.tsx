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

export default function AuditChecklist({
  projectId, data, meta, readOnly, group,
}: {
  projectId: string;
  data: ProjectGovernance;
  meta: GovernanceMeta;
  readOnly?: boolean;
  // On the Auditing Checklist page each area is its own tab.
  group?: string;
}) {
  const [todoOnly, setTodoOnly] = useState(false);
  const { checks: allChecks, score: allScore } = data.audit;
  const checks = group ? allChecks.filter((c) => c.group === group) : allChecks;
  const counted = checks.filter((c) => c.state !== "NA");
  const score = group
    ? { done: counted.filter((c) => c.state === "DONE").length, total: counted.length, percent: counted.length ? Math.round((counted.filter((c) => c.state === "DONE").length / counted.length) * 100) : 100 }
    : allScore;
  const groupLabel = meta.auditGroups.find((g) => g.key === group)?.label;
  return (
    <Card
      id="audit"
      title={groupLabel ?? "Auditing Checklist"}
      subtitle={groupLabel ? "Checked against this project's records. Click a gap to go where it's fixed." : "What the Project Workbook asks every project to keep, checked against this project's records. Click a gap to go where it's fixed."}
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
      <div className={`grid grid-cols-1 gap-4 ${group ? "" : "xl:grid-cols-2"}`}>
        {meta.auditGroups.filter((g) => !group || g.key === group).map((g) => {
          const all = checks.filter((c) => c.group === g.key);
          const list = all.filter((c) => !todoOnly || c.state === "TODO");
          if (!list.length)
            return group ? (
              <p key={g.key} className="text-sm text-emerald-700 dark:text-emerald-300">Nothing to do here.</p>
            ) : null;
          const counted = all.filter((c) => c.state !== "NA");
          const done = counted.filter((c) => c.state === "DONE").length;
          return (
            <div key={g.key} className="rounded-lg border border-slate-200 dark:border-slate-700">
              <div className={`flex items-center justify-between gap-2 px-3 py-2 border-b border-slate-100 dark:border-slate-700/70 ${group ? "sr-only" : ""}`}>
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

// The Auditing Checklist page's Summary tab: every area at a glance.
export function AuditSummary({ data, meta, onOpen }: { data: ProjectGovernance; meta: GovernanceMeta; onOpen: (group: string) => void }) {
  const { checks, score } = data.audit;
  return (
    <Card id="audit-summary" title="Audit summary" subtitle="How complete this project's records are against the Project Workbook. Open an area to see each check and fix the gaps."
      actions={<Meter done={score.done} total={score.total} label={`${score.percent}% complete`} />}>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
        {meta.auditGroups.map((g) => {
          const all = checks.filter((c) => c.group === g.key);
          if (!all.length) return null;
          const counted = all.filter((c) => c.state !== "NA");
          const done = counted.filter((c) => c.state === "DONE").length;
          const todo = all.filter((c) => c.state === "TODO");
          return (
            <button key={g.key} type="button" onClick={() => onOpen(g.key)}
              className="text-left rounded-lg border border-slate-200 dark:border-slate-700 p-3 hover:border-blue-300 hover:bg-blue-50/40 dark:hover:bg-slate-800 transition-colors">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">{g.label}</span>
                {counted.length ? (
                  <Pill tone={done === counted.length ? "green" : done === 0 ? "red" : "amber"}>{done} of {counted.length}</Pill>
                ) : (
                  <Pill tone="slate">Not yet</Pill>
                )}
              </div>
              <ul className="mt-2 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                {todo.slice(0, 2).map((c) => (
                  <li key={c.key} className="flex gap-1.5"><span aria-hidden="true" className="text-amber-600">●</span><span>{c.label}</span></li>
                ))}
                {todo.length > 2 && <li className="text-slate-500 dark:text-slate-400">and {todo.length - 2} more</li>}
                {!todo.length && <li className="text-emerald-700 dark:text-emerald-300">{counted.length ? "All done" : "Not needed at this phase"}</li>}
              </ul>
            </button>
          );
        })}
      </div>
    </Card>
  );
}
