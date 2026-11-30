import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import AppLayout from "../components/AppLayout";
import { SkeletonTable } from "../components/Skeleton";
import { useAuth } from "../auth/AuthContext";
import { getMeta, getPortfolio } from "../governance/api";
import ProjectGateways from "../governance/ProjectGateways";
import { CategoryBadge, GATEWAY_STATE_LABEL, GATEWAY_STATE_TONE, Meter, Pill, projectLink } from "../governance/ui";
import { GovernanceMeta, PortfolioRow } from "../governance/types";
import { STATUS_LABELS } from "../statusMeta";
import { ProjectStatus } from "../types";

// The two left-menu pages: Gateway Checklists and Auditing Checklist.
// Each lists every project's progress; pick one to work on its checklist,
// which is the same as the project's own Gateways & Audit tab.

type Mode = "gateways" | "audit";

export function GatewayChecklistsPage() {
  return <GovernancePage mode="gateways" />;
}
export function AuditingChecklistPage() {
  return <GovernancePage mode="audit" />;
}

function GovernancePage({ mode }: { mode: Mode }) {
  const { user, isViewer } = useAuth();
  const [params, setParams] = useSearchParams();
  const selected = params.get("project");
  const [rows, setRows] = useState<PortfolioRow[] | null>(null);
  const [meta, setMeta] = useState<GovernanceMeta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mine, setMine] = useState(false);
  const [hideClosed, setHideClosed] = useState(true);

  useEffect(() => {
    setRows(null);
    Promise.all([getPortfolio(), getMeta()])
      .then(([r, m]) => {
        setRows(r);
        setMeta(m);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Couldn't load"));
  }, [selected]);

  const shown = useMemo(
    () => (rows ?? []).filter((r) => (!mine || r.projectManager === user?.name) && (!hideClosed || !["COMPLETE", "CANCELLED"].includes(r.status))),
    [rows, mine, hideClosed, user?.name]
  );
  const current = rows?.find((r) => r.id === selected);
  const title = mode === "gateways" ? "Gateway Checklists" : "Auditing Checklist";
  const subtitle =
    mode === "gateways"
      ? "Project sizing, gateway maturity assessments and the phase document tracker for every project"
      : "What the Project Workbook requires of each project, checked against its records";

  if (selected) {
    return (
      <AppLayout
        title={current ? current.name : title}
        subtitle={
          <span className="flex flex-wrap items-center gap-x-3">
            <Link to={mode === "gateways" ? "/gateways" : "/auditing"} className="text-blue-700 dark:text-blue-300 hover:underline">
              ← All projects
            </Link>
            <span>{title}</span>
            <Link to={projectLink(selected, "gateways")} className="text-blue-700 dark:text-blue-300 hover:underline">
              Open the project →
            </Link>
          </span>
        }
      >
        <ProjectGateways projectId={selected} readOnly={isViewer} only={mode === "audit" ? "audit" : "gateways"} />
      </AppLayout>
    );
  }

  const open = (id: string) => setParams({ project: id });
  const totals = shown.reduce(
    (t, r) => ({
      unsized: t.unsized + (r.gateways.sizingComplete ? 0 : 1),
      awaiting: t.awaiting + r.gateways.gateways.filter((g) => g.state === "RECOMMENDED").length,
      docsGap: t.docsGap + (r.gateways.docsDueRequired - r.gateways.docsDueComplete),
      todo: t.todo + (r.audit.total - r.audit.done),
      audited: t.audited + (r.audit.done === r.audit.total ? 1 : 0),
    }),
    { unsized: 0, awaiting: 0, docsGap: 0, todo: 0, audited: 0 }
  );

  return (
    <AppLayout title={title} subtitle={subtitle}>
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden text-sm">
          {[["All projects", false], ["My projects", true]].map(([label, value]) => (
            <button key={String(label)} type="button" aria-pressed={mine === value} onClick={() => setMine(value as boolean)}
              className={`px-3 py-1.5 ${mine === value ? "bg-navy-700 text-white dark:bg-blue-600" : "bg-white text-slate-600 hover:bg-slate-50 dark:bg-slate-800 dark:text-slate-300"}`}>
              {label as string}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-1.5 text-sm text-slate-600 dark:text-slate-300">
          <input type="checkbox" checked={hideClosed} onChange={(e) => setHideClosed(e.target.checked)} />
          Hide complete and cancelled projects
        </label>
      </div>

      {error && <p className="text-sm text-red-700 dark:text-red-400">{error}</p>}
      {!rows || !meta ? (
        <SkeletonTable rows={5} />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
            {(mode === "gateways"
              ? [
                  ["Projects", shown.length, "in this view"],
                  ["Not yet sized", totals.unsized, "need the sizing tool"],
                  ["Waiting on the PSC", totals.awaiting, "gateways recommended"],
                  ["Documents to go", totals.docsGap, "required so far"],
                ]
              : [
                  ["Projects", shown.length, "in this view"],
                  ["Fully audit-ready", totals.audited, "every check done"],
                  ["Checks to do", totals.todo, "across these projects"],
                  ["Average", shown.length ? `${Math.round(shown.reduce((s, r) => s + r.audit.percent, 0) / shown.length)}%` : "—", "of checks done"],
                ]
            ).map(([label, value, note]) => (
              <div key={String(label)} className="card p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">{label}</div>
                <div className="text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-50 mt-1">{value}</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">{note}</div>
              </div>
            ))}
          </div>

          {shown.length === 0 ? (
            <p className="card p-6 text-sm text-slate-500 dark:text-slate-400">No projects in this view.</p>
          ) : (
            <div className="card overflow-x-auto relative">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-700">
                    <th className="px-4 py-2.5 font-medium">Project</th>
                    <th className="px-3 py-2.5 font-medium">Status</th>
                    {mode === "gateways" ? (
                      <>
                        <th className="px-3 py-2.5 font-medium">Category</th>
                        <th className="px-3 py-2.5 font-medium">Gateways</th>
                        <th className="px-3 py-2.5 font-medium">Documents due</th>
                      </>
                    ) : (
                      <>
                        <th className="px-3 py-2.5 font-medium">Checks</th>
                        <th className="px-3 py-2.5 font-medium">By area</th>
                        <th className="px-3 py-2.5 font-medium">Next to do</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-700/70">
                  {shown.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer" onClick={() => open(r.id)}>
                      <td className="px-4 py-3">
                        <button type="button" onClick={(e) => { e.stopPropagation(); open(r.id); }} className="font-medium text-left text-slate-900 dark:text-slate-100 hover:underline">
                          {r.name}
                        </button>
                        <div className="text-xs text-slate-500 dark:text-slate-400">{[r.bpRefNo || r.projectNumber, r.projectManager].filter(Boolean).join(" · ")}</div>
                      </td>
                      <td className="px-3 py-3 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {STATUS_LABELS[r.status as ProjectStatus] ?? r.status}
                        <div className="text-slate-500 dark:text-slate-400">Phase {r.gateways.phase} · {meta.phases[r.gateways.phase - 1]}</div>
                      </td>
                      {mode === "gateways" ? (
                        <>
                          <td className="px-3 py-3">
                            <CategoryBadge category={r.gateways.category} pathway={r.gateways.pathway} />
                            {r.gateways.pathway === "STANDARD" && !r.gateways.category && (
                              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{r.gateways.rated} of 13 rated</div>
                            )}
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex flex-wrap gap-1">
                              {r.gateways.gateways.map((g) =>
                                g.requirement === "not-needed" ? (
                                  <span key={g.gateway} className="text-[11px] text-slate-400 dark:text-slate-500 px-1">G{g.gateway} n/a</span>
                                ) : (
                                  <Pill key={g.gateway} tone={GATEWAY_STATE_TONE[g.state]} title={`Gateway ${g.gateway}: ${GATEWAY_STATE_LABEL[g.state]}`}>
                                    G{g.gateway}
                                    <span className="sr-only">: {GATEWAY_STATE_LABEL[g.state]}</span>
                                    {g.state === "ENDORSED" ? " ✓" : g.state === "RECOMMENDED" ? " …" : g.state === "NOT_ENDORSED" ? " ✕" : ""}
                                  </Pill>
                                )
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-3 w-44">
                            <Meter done={r.gateways.docsDueComplete} total={r.gateways.docsDueRequired} label="Complete" />
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="px-3 py-3 w-44">
                            <Meter done={r.audit.done} total={r.audit.total} label={`${r.audit.percent}%`} />
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex flex-wrap gap-1">
                              {meta.auditGroups.map((g) => {
                                const s = r.audit.groups[g.key];
                                if (!s || !s.total) return null;
                                const tone = s.done === s.total ? "green" : s.done === 0 ? "red" : "amber";
                                return (
                                  <Pill key={g.key} tone={tone} title={`${g.label}: ${s.done} of ${s.total}`}>
                                    {g.label.split(" ")[0]} {s.done}/{s.total}
                                  </Pill>
                                );
                              })}
                            </div>
                          </td>
                          <td className="px-3 py-3 text-xs text-slate-600 dark:text-slate-300 max-w-xs">
                            {r.audit.todo.length ? (
                              <>
                                {r.audit.todo[0].label}
                                {r.audit.todo.length > 1 && <span className="text-slate-500 dark:text-slate-400"> and {r.audit.todo.length - 1} more</span>}
                              </>
                            ) : (
                              <span className="text-emerald-700 dark:text-emerald-300">All done</span>
                            )}
                          </td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </AppLayout>
  );
}
