import { Link } from "react-router-dom";
import { useGovernance } from "./api";
import AuditChecklist from "./AuditChecklist";
import SizingCard from "./SizingCard";
import AssessmentsCard from "./AssessmentsCard";
import DocumentsCard from "./DocumentsCard";
import { BenefitsPanel } from "./Registers";
import { GovernanceMeta, ProjectGovernance } from "./types";
import { CategoryBadge, GATEWAY_STATE_SYMBOL, GATEWAY_STATE_LABEL, GATEWAY_STATE_TONE, Meter, Pill, projectLink } from "./ui";

// A project's Gateways & Audit tab, also shown on the Gateway Checklists
// and Auditing Checklist pages: the same data in both places.
export default function ProjectGateways({
  projectId,
  readOnly,
  only,
}: {
  projectId: string;
  readOnly?: boolean;
  // "audit" shows the audit checklist alone; "gateways" leaves it out.
  only?: "audit" | "gateways";
}) {
  const { data, meta, error } = useGovernance(projectId);
  if (error) return <p className="text-sm text-red-700 dark:text-red-400">{error}</p>;
  if (!data || !meta) return <div className="card p-6 shimmer h-40" aria-busy="true" />;
  const s = data.summary;
  return (
    <div className="space-y-5">
      <GatewayStrip data={data} meta={meta} />

      {only !== "gateways" && <AuditChecklist projectId={projectId} data={data} meta={meta} readOnly={readOnly} />}
      {only !== "audit" && (
        <>
          <SizingCard projectId={projectId} data={data} meta={meta} readOnly={readOnly} />
          <AssessmentsCard projectId={projectId} data={data} meta={meta} readOnly={readOnly} />
          <DocumentsCard projectId={projectId} data={data} meta={meta} readOnly={readOnly} />
          <div id="benefits" className="space-y-2 scroll-mt-28">
            <BenefitsPanel projectId={projectId} readOnly={readOnly} />
            <p className="text-xs text-slate-500 dark:text-slate-400 px-1">
              Lessons learnt are kept in the project's{" "}
              <Link to={projectLink(projectId, "site", "lessons-learned")} className="text-blue-700 dark:text-blue-300 underline">
                Lessons Learned
              </Link>{" "}
              register, with an owner, due date and Periscope reference for each.
            </p>
          </div>
        </>
      )}
    </div>
  );
}

// The one-line overview: category, phase and gateways, documents and audit.
export function GatewayStrip({ data, meta }: { data: ProjectGovernance; meta: GovernanceMeta }) {
  const s = data.summary;
  return (
      <div className="card p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Category</div>
            <div className="mt-1 flex items-center gap-2">
              <CategoryBadge category={s.category} pathway={s.pathway} />
              {s.pathway === "STANDARD" && s.score !== null && <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">score {s.score.toFixed(2)}</span>}
            </div>
          </div>
          <div className="flex-1 min-w-[18rem]">
            <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">Phase {s.phase} of 6 · {meta.phases[s.phase - 1]}</div>
            <ol className="flex items-center gap-1" aria-label="Project phases and gateways">
              {meta.phases.map((p, i) => {
                const g = s.gateways.find((x) => x.gateway === i + 1);
                const passed = i + 1 < s.phase;
                const current = i + 1 === s.phase;
                return (
                  <li key={p} className="flex-1 min-w-0" title={g ? `Gateway ${g.gateway}: ${g.requirement === "not-needed" ? "not needed" : GATEWAY_STATE_LABEL[g.state]}` : p}>
                    <div className={`h-1.5 rounded-full ${passed ? "bg-emerald-500" : current ? "bg-blue-500" : "bg-slate-200 dark:bg-slate-700"}`} />
                    <div className={`mt-1 text-[11px] truncate ${current ? "font-semibold text-slate-800 dark:text-slate-100" : "text-slate-500 dark:text-slate-400"}`}>{p}</div>
                    {g && (
                      <div className="mt-0.5">
                        {g.requirement === "not-needed" ? (
                          <span className="text-[11px] text-slate-400 dark:text-slate-500">G{g.gateway} n/a</span>
                        ) : (
                          <Pill tone={GATEWAY_STATE_TONE[g.state]} title={`Gateway ${g.gateway}: ${GATEWAY_STATE_LABEL[g.state]}`}>
                            G{g.gateway} {GATEWAY_STATE_SYMBOL[g.state]}
                            <span className="sr-only">: {GATEWAY_STATE_LABEL[g.state]}</span>
                          </Pill>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          </div>
          <Meter done={s.docsDueComplete} total={s.docsDueRequired} label="Documents due" />
          <Meter done={data.audit.score.done} total={data.audit.score.total} label="Audit checks" />
        </div>
      </div>
  );
}
