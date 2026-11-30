import { useState } from "react";
import { refreshGovernance, saveDocument } from "./api";
import { Card, inputCls, Meter, Pill, Select } from "./ui";
import { GovernanceMeta, ProjectGovernance, Requirement, TrackerRow } from "./types";

// The Phase Document Tracker: every required document for the project's
// category, where it's stored, its status and who reviewed it. Rows the
// dashboard already knows about (sizing, gateways, benefits, lessons)
// complete themselves.

const REQ_LABEL: Record<Requirement, string> = {
  required: "Required",
  recommended: "Recommended",
  optional: "If required",
  "not-needed": "Not needed",
  unknown: "Depends on category",
};
const REQ_TONE: Record<Requirement, "green" | "amber" | "red" | "slate" | "blue"> = {
  required: "blue",
  recommended: "slate",
  optional: "slate",
  "not-needed": "slate",
  unknown: "amber",
};

const isUrl = (s: string) => /^https?:\/\//i.test(s);

export default function DocumentsCard({ projectId, data, meta, readOnly }: { projectId: string; data: ProjectGovernance; meta: GovernanceMeta; readOnly?: boolean }) {
  const [all, setAll] = useState(false);
  const s = data.summary;
  const rows = s.documents.filter((d) => all || d.requirement !== "not-needed");
  return (
    <Card
      id="documents"
      title="Phase Document Tracker"
      subtitle="The auditable record for every gateway, handover and the quarterly Compliance Schedule review. Add a TRIM reference or link for each document."
      actions={
        <>
          <Meter done={s.docsDueComplete} total={s.docsDueRequired} label="Due so far" />
          <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
            <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />
            Show documents not needed
          </label>
        </>
      }
    >
      <div className="space-y-4">
        {meta.phases.map((phase, i) => {
          const list = rows.filter((d) => d.phase === i + 1);
          if (!list.length) return null;
          const current = s.phase === i + 1;
          return (
            <div key={phase} id={`doc-phase-${i + 1}`} className="scroll-mt-28">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5 flex items-center gap-2">
                Phase {i + 1} · {phase}
                {current && <Pill tone="blue">Current phase</Pill>}
              </h3>
              <ul className="rounded-lg border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-700/70">
                {list.map((d) => (
                  <DocRow key={d.key} row={d} projectId={projectId} meta={meta} readOnly={readOnly} />
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function DocRow({ row, projectId, meta, readOnly }: { row: TrackerRow; projectId: string; meta: GovernanceMeta; readOnly?: boolean }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState({ link: row.link ?? "", reviewedBy: row.reviewedBy ?? "", reviewDate: row.reviewDate?.slice(0, 10) ?? "", notes: row.notes ?? "" });
  const [error, setError] = useState<string | null>(null);

  async function save(patch: Partial<typeof draft & { status: string }>) {
    setError(null);
    try {
      await saveDocument(projectId, row.key, { status: row.auto ? "COMPLETE" : row.status, ...draft, ...patch });
      await refreshGovernance(projectId);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save");
    }
  }
  const done = row.status === "COMPLETE";
  const na = row.status === "NOT_APPLICABLE";
  return (
    <li className={`p-3 ${row.requirement === "not-needed" ? "opacity-60" : ""}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span aria-hidden="true" className={`w-5 h-5 shrink-0 rounded-full flex items-center justify-center text-[11px] ${done ? "bg-emerald-600 text-white" : na ? "bg-slate-300 text-slate-700 dark:bg-slate-600 dark:text-slate-200" : row.status === "IN_PROGRESS" ? "bg-amber-400 text-white" : "border-2 border-slate-300 dark:border-slate-600"}`}>
          {done ? "✓" : na ? "–" : ""}
        </span>
        <div className="flex-1 min-w-[14rem]">
          <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="text-sm text-left text-slate-800 dark:text-slate-100 hover:underline">
            {row.label}
          </button>
          <div className="flex flex-wrap items-center gap-1.5 mt-1 text-xs text-slate-500 dark:text-slate-400">
            <Pill tone={REQ_TONE[row.requirement]}>{REQ_LABEL[row.requirement]}</Pill>
            {row.auto && <Pill tone="green">{row.autoNote}</Pill>}
            {row.link && (isUrl(row.link) ? <a href={row.link} target="_blank" rel="noreferrer" className="text-blue-700 dark:text-blue-300 hover:underline">Open document</a> : <span className="font-mono">{row.link}</span>)}
            {row.reviewedBy && <span>Reviewed by {row.reviewedBy}{row.reviewDate ? ` on ${new Date(row.reviewDate).toLocaleDateString("en-AU")}` : ""}</span>}
          </div>
        </div>
        <div className="w-44">
          {row.auto ? (
            <span className="text-xs text-emerald-700 dark:text-emerald-300">Complete (from the dashboard)</span>
          ) : (
            <Select ariaLabel={`Status of ${row.label}`} disabled={readOnly} value={row.status} blank="Not started" options={meta.options.docStatus.filter((o) => o.value !== "NOT_STARTED")} onChange={(v) => save({ status: v || "NOT_STARTED" })} />
          )}
        </div>
      </div>
      {error && <p className="mt-2 text-xs text-red-700 dark:text-red-400">{error}</p>}
      {open && (
        <fieldset disabled={readOnly} className="min-w-0 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 mt-3 pl-8">
          <input aria-label="Link or TRIM reference" placeholder="TRIM ref. or link" className={inputCls} value={draft.link} onChange={(e) => setDraft({ ...draft, link: e.target.value })} onBlur={() => draft.link !== (row.link ?? "") && save({})} />
          <input aria-label="Reviewed by" placeholder="Reviewed by" className={inputCls} value={draft.reviewedBy} onChange={(e) => setDraft({ ...draft, reviewedBy: e.target.value })} onBlur={() => draft.reviewedBy !== (row.reviewedBy ?? "") && save({})} />
          <input aria-label="Review date" type="date" className={inputCls} value={draft.reviewDate} onChange={(e) => setDraft({ ...draft, reviewDate: e.target.value })} onBlur={() => draft.reviewDate !== (row.reviewDate?.slice(0, 10) ?? "") && save({})} />
          <input aria-label="Notes" placeholder="Notes" className={inputCls} value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} onBlur={() => draft.notes !== (row.notes ?? "") && save({})} />
        </fieldset>
      )}
    </li>
  );
}
