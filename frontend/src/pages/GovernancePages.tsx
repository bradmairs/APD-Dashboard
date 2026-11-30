import { ReactNode, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import AppLayout from "../components/AppLayout";
import { SkeletonTable } from "../components/Skeleton";
import { useAuth } from "../auth/AuthContext";
import { getMeta, getPortfolio } from "../governance/api";
import ProjectSectionMenu from "../components/ProjectSectionMenu";
import AuditChecklist, { AuditSummary } from "../governance/AuditChecklist";
import AssessmentsCard from "../governance/AssessmentsCard";
import DocumentsCard from "../governance/DocumentsCard";
import SizingCard from "../governance/SizingCard";
import { GatewayStrip } from "../governance/ProjectGateways";
import { BenefitsPanel } from "../governance/Registers";
import { useGovernance } from "../governance/api";
import { confirmLeave } from "../governance/unsaved";
import { JumpSection } from "../components/SectionJumpNav";
import { CategoryBadge, GATEWAY_STATE_SYMBOL, GATEWAY_STATE_LABEL, GATEWAY_STATE_TONE, Meter, Pill, projectLink } from "../governance/ui";
import { GovernanceMeta, PortfolioRow, ProjectGovernance } from "../governance/types";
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
    return <ChecklistWorkspace mode={mode} projectId={selected} rows={rows} readOnly={isViewer} />;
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

// ---- One project's checklist, in tabs ------------------------------
// Like a project page: a menu down the side with each part of the
// checklist as its own tab (and its sub-sections under the open one), so
// it isn't one long page. On a phone the tabs sit in a row at the top.

type TabDef = { id: string; label: string; sections: JumpSection[]; badge?: ReactNode };

function gatewayTabs(data: ProjectGovernance, meta: GovernanceMeta): TabDef[] {
  const s = data.summary;
  const handoverOn = (g: number) => {
    const a = data.assessments.find((x) => x.gateway === g);
    return !!a?.handover && a.handover !== "NO";
  };
  const docTotal = s.documents.filter((d) => d.requirement === "required" && d.status !== "NOT_APPLICABLE");
  return [
    { id: "summary", label: "Summary", sections: [] },
    {
      id: "sizing",
      label: "Project Sizing",
      sections: s.pathway === "STANDARD"
        ? [{ id: "sizing-details", label: "Details" }, { id: "sizing-factors", label: "13 decision factors" }, { id: "sizing-adjustment", label: "Manual adjustment" }]
        : [{ id: "sizing-details", label: "Details" }],
      badge: <CategoryBadge category={s.category} pathway={s.pathway} />,
    },
    ...meta.gateways.map((g) => {
      const st = s.gateways.find((x) => x.gateway === g.gateway)!;
      return {
        id: `gateway-${g.gateway}`,
        label: `Gateway ${g.gateway} · ${g.phase}`,
        sections: [
          { id: "gw-assessment", label: "1. Maturity assessment" },
          { id: "gw-endorsement", label: "2. Stakeholder endorsement" },
          ...(handoverOn(g.gateway) ? [{ id: "gw-handover", label: "3. Handover confirmation" }] : []),
          { id: "gw-recommendation", label: `${handoverOn(g.gateway) ? 4 : 3}. Recommendation to PSC` },
          { id: "gw-psc", label: `${handoverOn(g.gateway) ? 5 : 4}. PSC & Delegate decision` },
        ],
        badge:
          st.requirement === "not-needed" ? (
            <span className="text-[11px] text-slate-500 dark:text-slate-400">n/a</span>
          ) : (
            <Pill tone={GATEWAY_STATE_TONE[st.state]} title={GATEWAY_STATE_LABEL[st.state]}>
              {GATEWAY_STATE_SYMBOL[st.state]}
            </Pill>
          ),
      };
    }),
    {
      id: "documents",
      label: "Document Tracker",
      sections: meta.phases
        .map((p, i) => ({ id: `doc-phase-${i + 1}`, label: `Phase ${i + 1} · ${p}` }))
        .filter((_, i) => s.documents.some((d) => d.phase === i + 1 && d.requirement !== "not-needed")),
      badge: <span className="text-[11px] tabular-nums text-slate-500 dark:text-slate-400">{docTotal.filter((d) => d.status === "COMPLETE").length}/{docTotal.length}</span>,
    },
    {
      id: "benefits",
      label: "Benefits Realisation",
      sections: [],
      badge: data.benefits.length ? <span className="text-[11px] text-slate-500 dark:text-slate-400">{data.benefits.length}</span> : undefined,
    },
  ];
}

function auditTabs(data: ProjectGovernance, meta: GovernanceMeta): TabDef[] {
  const { score } = data.audit;
  return [
    { id: "summary", label: "Summary", sections: [], badge: <span className="text-[11px] tabular-nums text-slate-500 dark:text-slate-400">{score.percent}%</span> },
    ...meta.auditGroups
      .filter((g) => data.audit.checks.some((c) => c.group === g.key))
      .map((g) => {
        const counted = data.audit.checks.filter((c) => c.group === g.key && c.state !== "NA");
        const done = counted.filter((c) => c.state === "DONE").length;
        return {
          id: g.key,
          label: g.label,
          sections: [],
          badge: counted.length ? (
            <Pill tone={done === counted.length ? "green" : done === 0 ? "red" : "amber"}>{done}/{counted.length}</Pill>
          ) : (
            <span className="text-[11px] text-slate-500 dark:text-slate-400">n/a</span>
          ),
        };
      }),
  ];
}

function ChecklistWorkspace({ mode, projectId, rows, readOnly }: { mode: Mode; projectId: string; rows: PortfolioRow[] | null; readOnly: boolean }) {
  const [params, setParams] = useSearchParams();
  const { data, meta, error } = useGovernance(projectId);
  const current = rows?.find((r) => r.id === projectId);
  const base = mode === "gateways" ? "/gateways" : "/auditing";
  const title = mode === "gateways" ? "Gateway Checklists" : "Auditing Checklist";
  const tabs = data && meta ? (mode === "gateways" ? gatewayTabs(data, meta) : auditTabs(data, meta)) : [];
  const view = tabs.some((t) => t.id === params.get("view")) ? params.get("view")! : "summary";

  function select(id: string) {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      if (id === "summary") next.delete("view");
      else next.set("view", id);
      return next;
    });
    window.scrollTo({ top: 0 });
  }
  function choose(id: string) {
    if (id !== view && !confirmLeave()) return;
    select(id);
  }

  const menu =
    tabs.length > 0 ? (
      <ProjectSectionMenu
        ariaLabel={`${title} sections`}
        projectId={projectId}
        tabs={tabs.map((t) => ({ id: t.id, label: t.label }))}
        sections={Object.fromEntries(tabs.map((t) => [t.id, t.sections]))}
        counts={{}}
        tabBadges={Object.fromEntries(tabs.map((t) => [t.id, t.badge]))}
        activeTab={view}
        onSelectTab={select}
        canLeave={confirmLeave}
        back={{ to: base, label: "← All projects" }}
        projectHref={(id) => `${base}?project=${id}${view !== "summary" ? `&view=${view}` : ""}`}
      />
    ) : undefined;

  let body: ReactNode = null;
  if (data && meta) {
    if (mode === "gateways") {
      if (view === "summary") body = <GatewaysSummary data={data} meta={meta} onOpen={choose} />;
      else if (view === "sizing") body = <SizingCard projectId={projectId} data={data} meta={meta} readOnly={readOnly} />;
      else if (view.startsWith("gateway-")) {
        const n = Number(view.slice(8));
        body = <AssessmentsCard key={n} projectId={projectId} data={data} meta={meta} readOnly={readOnly} fixedGateway={n} />;
      } else if (view === "documents") body = <DocumentsCard projectId={projectId} data={data} meta={meta} readOnly={readOnly} />;
      else if (view === "benefits")
        body = (
          <div className="space-y-2">
            <BenefitsPanel projectId={projectId} readOnly={readOnly} />
            <p className="text-xs text-slate-500 dark:text-slate-400 px-1">
              Lessons learnt are kept in the project's{" "}
              <Link to={projectLink(projectId, "site", "lessons-learned")} className="text-blue-700 dark:text-blue-300 underline">Lessons Learned</Link> register.
            </p>
          </div>
        );
    } else {
      body = view === "summary"
        ? <AuditSummary data={data} meta={meta} onOpen={choose} />
        : <AuditChecklist projectId={projectId} data={data} meta={meta} readOnly={readOnly} group={view} />;
    }
  }

  return (
    <AppLayout
      title={current?.name ?? title}
      subtitle={
        <span className="flex flex-wrap items-center gap-x-3">
          <Link to={base} className="text-blue-700 dark:text-blue-300 hover:underline lg:hidden">← All projects</Link>
          <span>{title}</span>
          <Link to={projectLink(projectId, "gateways")} className="text-blue-700 dark:text-blue-300 hover:underline">Open the project →</Link>
        </span>
      }
      secondaryNav={menu}
    >
      {error && <p className="text-sm text-red-700 dark:text-red-400">{error}</p>}
      {!data || !meta ? (
        <div className="card p-6 shimmer h-40" aria-busy="true" />
      ) : (
        <div className="space-y-5">
          {/* Phones and tablets: the tabs as a row (the side menu shows from lg up). */}
          <div className="lg:hidden -mx-1 overflow-x-auto">
            <div role="tablist" aria-label={`${title} sections`} className="flex gap-1.5 px-1 pb-1 min-w-max">
              {tabs.map((t) => (
                <button key={t.id} type="button" role="tab" aria-selected={t.id === view} onClick={() => choose(t.id)}
                  ref={t.id === view ? (el) => el?.scrollIntoView({ block: "nearest", inline: "center" }) : undefined}
                  className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm border ${t.id === view ? "bg-navy-700 text-white border-navy-700 dark:bg-blue-600 dark:border-blue-600" : "bg-white text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700"}`}>
                  {t.label}
                </button>
              ))}
            </div>
          </div>
          {view === "summary" && <GatewayStrip data={data} meta={meta} />}
          {body}
        </div>
      )}
    </AppLayout>
  );
}

// The Gateway Checklists page's Summary tab: each part, its state and a
// way in.
function GatewaysSummary({ data, meta, onOpen }: { data: ProjectGovernance; meta: GovernanceMeta; onOpen: (id: string) => void }) {
  const s = data.summary;
  const tile = "text-left rounded-lg border border-slate-200 dark:border-slate-700 p-3 hover:border-blue-300 hover:bg-blue-50/40 dark:hover:bg-slate-800 transition-colors";
  const docsFor = (phase: number) => s.documents.filter((d) => d.phase === phase && d.requirement === "required" && d.status !== "NOT_APPLICABLE");
  return (
    <div className="card p-4 sm:p-5">
      <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Where this project is up to</h2>
      <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5 mb-3">Open a part to work on it.</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
        <button type="button" className={tile} onClick={() => onOpen("sizing")}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">Project Sizing</span>
            <CategoryBadge category={s.category} pathway={s.pathway} />
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-2">
            {s.pathway !== "STANDARD" ? "Follows its own pathway" : s.category ? `Risk Exposure Score ${s.score?.toFixed(2)}` : `${s.rated} of 13 factors rated`}
          </p>
        </button>
        {s.gateways.map((g) => {
          const docs = docsFor(g.gateway);
          return (
            <button key={g.gateway} type="button" className={`${tile} ${g.requirement === "not-needed" ? "opacity-70" : ""}`} onClick={() => onOpen(`gateway-${g.gateway}`)}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">Gateway {g.gateway} · {g.phase}</span>
                {g.requirement === "not-needed" ? <Pill tone="slate">Not needed</Pill> : <Pill tone={GATEWAY_STATE_TONE[g.state]}>{GATEWAY_STATE_LABEL[g.state]}</Pill>}
              </div>
              {docs.length > 0 && (
                <div className="mt-2">
                  <Meter done={docs.filter((d) => d.status === "COMPLETE").length} total={docs.length} label={`Phase ${g.gateway} documents`} />
                </div>
              )}
              {g.gateway === s.phase && <p className="text-xs text-blue-700 dark:text-blue-300 mt-2">Current phase</p>}
            </button>
          );
        })}
        <button type="button" className={tile} onClick={() => onOpen("documents")}>
          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">Document Tracker</div>
          <div className="mt-2"><Meter done={s.docsComplete} total={s.docsRequired} label="All required documents" /></div>
        </button>
        <button type="button" className={tile} onClick={() => onOpen("benefits")}>
          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">Benefits Realisation</div>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-2">{data.benefits.length ? `${data.benefits.length} benefit${data.benefits.length === 1 ? "" : "s"} recorded` : "No benefits recorded yet"}</p>
        </button>
      </div>
    </div>
  );
}
