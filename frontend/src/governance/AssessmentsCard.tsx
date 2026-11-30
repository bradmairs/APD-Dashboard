import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { refreshGovernance, saveAssessment } from "./api";
import { ANSWER_TONES, Card, CONFIDENCE_TONES, Field, GATEWAY_STATE_LABEL, GATEWAY_STATE_TONE, inputCls, Pill, projectLink, Segmented, Select } from "./ui";
import { GatewayAssessment, GovernanceMeta, ProjectGovernance } from "./types";
import { formatDate } from "../format";
import { useUnsaved } from "./unsaved";

// Gateway Maturity Assessment & Endorsement, one gateway at a time. The
// self-assessment shows what the dashboard's own records say beside each
// question, with links to check them.

const EVIDENCE: Record<string, string[]> = {
  costing: ["budget.approved", "budget.businessCase", "budget.forecast"],
  dates: ["schedule.milestones", "schedule.target"],
  governance: ["info.details"],
  risks: ["risk.identified", "risk.assessed", "risk.reviewed"],
  delivered: ["schedule.milestones"],
  closeout: ["risk.reviewed", "contracts.variations", "gateways.close"],
};

type Form = Omit<GatewayAssessment, "gateway" | "updatedByName" | "updatedAt">;

function toForm(a: GatewayAssessment | undefined): Form {
  return {
    handover: a?.handover ?? "",
    assessmentDate: a?.assessmentDate?.slice(0, 10) ?? "",
    preparedBy: a?.preparedBy ?? "",
    answers: structuredClone(a?.answers ?? {}),
    endorsements: structuredClone(a?.endorsements ?? {}),
    handoverAnswers: structuredClone(a?.handoverAnswers ?? {}),
    receivingLead: a?.receivingLead ?? "",
    handoverAcceptedDate: a?.handoverAcceptedDate?.slice(0, 10) ?? "",
    recommendation: a?.recommendation ?? "",
    conditions: a?.conditions ?? "",
    pscChair: a?.pscChair ?? "",
    pscDecision: a?.pscDecision ?? "",
    pscDate: a?.pscDate?.slice(0, 10) ?? "",
    delegateName: a?.delegateName ?? "",
    delegateDecision: a?.delegateDecision ?? "",
    delegateDate: a?.delegateDate?.slice(0, 10) ?? "",
  };
}

export default function AssessmentsCard({
  projectId, data, meta, readOnly, fixedGateway,
}: {
  projectId: string;
  data: ProjectGovernance;
  meta: GovernanceMeta;
  readOnly?: boolean;
  // On the Gateway Checklists page each gateway is its own tab.
  fixedGateway?: number;
}) {
  const summary = data.summary;
  // Start on the first gateway still to be endorsed.
  const firstOpen = summary.gateways.find((g) => g.requirement !== "not-needed" && g.state !== "ENDORSED")?.gateway ?? 1;
  const [chosen, setGateway] = useState(firstOpen);
  const gateway = fixedGateway ?? chosen;
  const def = meta.gateways.find((g) => g.gateway === gateway)!;
  const saved = data.assessments.find((a) => a.gateway === gateway);
  const [form, setForm] = useState<Form>(() => toForm(saved));
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setForm(toForm(data.assessments.find((a) => a.gateway === gateway)));
    setDirty(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gateway]);
  useEffect(() => {
    if (!dirty) setForm(toForm(saved));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved?.updatedAt]);

  useUnsaved("assessment", dirty);
  const set = (patch: Partial<Form>) => {
    setForm((f) => ({ ...f, ...patch }));
    setDirty(true);
  };
  const state = summary.gateways.find((g) => g.gateway === gateway)!;
  const checks = new Map(data.audit.checks.map((c) => [c.key, c]));
  const phaseDocs = summary.documents.filter((d) => d.phase === gateway && d.requirement === "required");
  const phaseDocsDone = phaseDocs.filter((d) => d.status === "COMPLETE" || d.status === "NOT_APPLICABLE").length;

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await saveAssessment(projectId, gateway, form);
      setDirty(false);
      await refreshGovernance(projectId);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card
      id="assessments"
      title={fixedGateway ? `Gateway ${gateway} Maturity Assessment & Endorsement` : "Gateway Maturity Assessment & Endorsement"}
      subtitle="Complete before every gateway and at each handover. The team's assessment and sign-offs make a recommendation to the Portfolio Steering Committee (PSC); once endorsed, the Financial Delegate approves (QDOC/1158)."
      actions={
        !readOnly && (
          <button type="button" onClick={save} disabled={!dirty || saving} className="px-3 py-1.5 text-sm rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40">
            {saving ? "Saving…" : dirty ? `Save Gateway ${gateway}` : "Saved"}
          </button>
        )
      }
    >
      {!fixedGateway && (
      <div role="tablist" aria-label="Gateway" className="flex flex-wrap gap-2 mb-4">
        {summary.gateways.map((g) => (
          <button
            key={g.gateway}
            role="tab"
            type="button"
            aria-selected={g.gateway === gateway}
            onClick={() => {
              if (dirty && !window.confirm("You have unsaved changes on this gateway. Leave without saving?")) return;
              setGateway(g.gateway);
            }}
            className={`rounded-lg border px-3 py-2 text-left transition-colors ${
              g.gateway === gateway ? "border-blue-500 ring-2 ring-blue-500/20 bg-blue-50/60 dark:bg-blue-600/10" : "border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
            } ${g.requirement === "not-needed" ? "opacity-60" : ""}`}
          >
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">Gateway {g.gateway}</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">End of {g.phase}</div>
            <div className="mt-1">
              {g.requirement === "not-needed" ? <Pill tone="slate">Not needed</Pill> : <Pill tone={GATEWAY_STATE_TONE[g.state]}>{GATEWAY_STATE_LABEL[g.state]}</Pill>}
            </div>
          </button>
        ))}
      </div>
      )}
      {fixedGateway && (
        <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>End of {def.phase}</span>
          {state.requirement !== "not-needed" && <Pill tone={GATEWAY_STATE_TONE[state.state]}>{GATEWAY_STATE_LABEL[state.state]}</Pill>}
        </div>
      )}

      {state.requirement === "not-needed" && (
        <p className="mb-3 text-sm rounded-lg bg-slate-50 dark:bg-slate-800/60 p-3 text-slate-600 dark:text-slate-300">
          Gateway {gateway} isn't required for this project's category. You can still record one if the Sponsor asks for it.
        </p>
      )}
      {error && <p className="mb-3 text-sm text-red-700 dark:text-red-400">{error}</p>}
      {saved?.updatedByName && !dirty && (
        <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">Last saved by {saved.updatedByName} on {formatDate(saved.updatedAt)}</p>
      )}

      <fieldset disabled={readOnly} className="min-w-0 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <Field label="Is this also a handover?">
            <Select value={form.handover} options={meta.options.handover} onChange={(v) => set({ handover: v })} />
          </Field>
          <Field label="Date of assessment">
            <input type="date" className={inputCls} value={form.assessmentDate ?? ""} onChange={(e) => set({ assessmentDate: e.target.value })} />
          </Field>
          <Field label="Prepared by">
            <input className={inputCls} value={form.preparedBy ?? ""} onChange={(e) => set({ preparedBy: e.target.value })} />
          </Field>
        </div>

        <Section id="gw-assessment" n={1} title="Project maturity assessment" sub="Project Manager self-assessment">
          <ul className="space-y-3">
            {def.questions.map((q) => {
              const a = form.answers[q.key] ?? {};
              const evidence = (EVIDENCE[q.key] ?? []).map((k) => checks.get(k)).filter(Boolean);
              return (
                <li key={q.key} className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="text-sm text-slate-800 dark:text-slate-100 max-w-3xl">{q.text}</p>
                    <Segmented
                      label={`Confidence: ${q.text}`}
                      value={a.confidence}
                      options={meta.options.confidence}
                      tones={CONFIDENCE_TONES}
                      onChange={(v) => set({ answers: { ...form.answers, [q.key]: { ...a, confidence: v } } })}
                    />
                  </div>
                  {(evidence.length > 0 || q.key === "documents") && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      <span className="text-xs text-slate-500 dark:text-slate-400">From the dashboard:</span>
                      {q.key === "documents" && (
                        <a href="#documents" className="text-xs">
                          <Pill wrap tone={phaseDocsDone === phaseDocs.length ? "green" : "amber"}>
                            {phaseDocsDone} of {phaseDocs.length} required documents for this phase
                          </Pill>
                        </a>
                      )}
                      {evidence.map((c) => (
                        <Link key={c!.key} to={projectLink(projectId, c!.tab, c!.section)} title={c!.detail} className="text-xs">
                          <Pill wrap tone={c!.state === "DONE" ? "green" : c!.state === "NA" ? "slate" : "amber"}>
                            {c!.state === "DONE" ? "✓ " : c!.state === "TODO" ? "! " : ""}
                            {c!.label}
                          </Pill>
                        </Link>
                      ))}
                    </div>
                  )}
                  <input
                    aria-label="Comments / evidence"
                    placeholder="Comments / evidence"
                    className={`${inputCls} mt-2`}
                    value={a.comments ?? ""}
                    onChange={(e) => set({ answers: { ...form.answers, [q.key]: { ...a, comments: e.target.value } } })}
                  />
                </li>
              );
            })}
          </ul>
        </Section>

        <Section id="gw-endorsement" n={2} title="Stakeholder endorsement" sub="Each role confirms they support progressing to the gateway. Leave roles that don't apply blank.">
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[46rem]">
              <thead>
                <tr className="text-left text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-1.5 pr-2 font-medium">Role</th>
                  <th className="py-1.5 pr-2 font-medium">Name</th>
                  <th className="py-1.5 pr-2 font-medium">Endorses progression?</th>
                  <th className="py-1.5 pr-2 font-medium">Comments</th>
                  <th className="py-1.5 font-medium">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700/70">
                {def.roles.map((r) => {
                  const e = form.endorsements[r.key] ?? {};
                  const up = (patch: Record<string, string>) => set({ endorsements: { ...form.endorsements, [r.key]: { ...e, ...patch } } });
                  return (
                    <tr key={r.key}>
                      <td className="py-2 pr-2 text-slate-700 dark:text-slate-200 w-56">{r.label}</td>
                      <td className="py-2 pr-2"><input aria-label={`${r.label} name`} className={inputCls} value={e.name ?? ""} onChange={(x) => up({ name: x.target.value })} /></td>
                      <td className="py-2 pr-2 w-44"><Select ariaLabel={`${r.label} endorses`} value={e.decision} options={meta.options.endorse} onChange={(v) => up({ decision: v })} /></td>
                      <td className="py-2 pr-2"><input aria-label={`${r.label} comments`} className={inputCls} value={e.comments ?? ""} onChange={(x) => up({ comments: x.target.value })} /></td>
                      <td className="py-2 w-36"><input aria-label={`${r.label} date`} type="date" className={inputCls} value={e.date ?? ""} onChange={(x) => up({ date: x.target.value })} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Section>

        {form.handover && form.handover !== "NO" && (
          <Section id="gw-handover" n={3} title="Handover confirmation" sub="The receiving team completes this before accepting the handover.">
            <ul className="space-y-2">
              {meta.handoverQuestions.map((q) => {
                const a = form.handoverAnswers[q.key] ?? {};
                return (
                  <li key={q.key} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-700 p-3">
                    <p className="text-sm text-slate-800 dark:text-slate-100 max-w-2xl">{q.text}</p>
                    <Segmented label={q.text} value={a.answer} options={meta.options.endorse}
                      tones={ANSWER_TONES}
                      onChange={(v) => set({ handoverAnswers: { ...form.handoverAnswers, [q.key]: { ...a, answer: v } } })} />
                  </li>
                );
              })}
            </ul>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
              <Field label="Receiving team lead (name & role)">
                <input className={inputCls} value={form.receivingLead ?? ""} onChange={(e) => set({ receivingLead: e.target.value })} />
              </Field>
              <Field label="Date accepted">
                <input type="date" className={inputCls} value={form.handoverAcceptedDate ?? ""} onChange={(e) => set({ handoverAcceptedDate: e.target.value })} />
              </Field>
            </div>
          </Section>
        )}

        <Section id="gw-recommendation" n={form.handover && form.handover !== "NO" ? 4 : 3} title="Recommendation to the Portfolio Steering Committee">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Team recommendation">
              <Select value={form.recommendation} options={meta.options.recommendation} onChange={(v) => set({ recommendation: v })} />
            </Field>
            <Field label="Conditions / key points for PSC attention" wide>
              <textarea rows={3} className={inputCls} placeholder="e.g. specific risks, cost sensitivities, dependencies" value={form.conditions ?? ""} onChange={(e) => set({ conditions: e.target.value })} />
            </Field>
          </div>
        </Section>

        <Section id="gw-psc" n={form.handover && form.handover !== "NO" ? 5 : 4} title="PSC endorsement & Financial Delegate approval">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {([
              ["Portfolio Steering Committee (Chair)", "pscChair", "pscDecision", "pscDate"],
              ["Financial Delegate (Instrument of Delegation QDOC/1158)", "delegateName", "delegateDecision", "delegateDate"],
            ] as const).map(([label, name, decision, date]) => (
              <div key={name} className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-2">
                <div className="text-sm font-medium text-slate-800 dark:text-slate-100">{label}</div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <Field label="Name"><input className={inputCls} value={form[name] ?? ""} onChange={(e) => set({ [name]: e.target.value } as Partial<Form>)} /></Field>
                  <Field label="Decision"><Select value={form[decision]} options={meta.options.decision} onChange={(v) => set({ [decision]: v } as Partial<Form>)} /></Field>
                  <Field label="Date"><input type="date" className={inputCls} value={form[date] ?? ""} onChange={(e) => set({ [date]: e.target.value } as Partial<Form>)} /></Field>
                </div>
              </div>
            ))}
          </div>
        </Section>
      </fieldset>
    </Card>
  );
}

function Section({ id, n, title, sub, children }: { id?: string; n: number; title: string; sub?: string; children: React.ReactNode }) {
  return (
    <div id={id} className="scroll-mt-28">
      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
        <span className="inline-flex items-center justify-center w-5 h-5 mr-1.5 rounded-full bg-navy-700 text-white text-[11px] dark:bg-blue-600">{n}</span>
        {title}
      </h3>
      {sub && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-2">{sub}</p>}
      <div className={sub ? "" : "mt-2"}>{children}</div>
    </div>
  );
}
