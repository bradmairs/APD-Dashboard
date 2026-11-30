import { useEffect, useMemo, useState } from "react";
import { refreshGovernance, saveSizing } from "./api";
import { Card, CategoryBadge, Field, inputCls, Pill, RATING_TONES, Segmented, Select } from "./ui";
import { GovernanceMeta, ProjectGovernance, SizingFactor } from "./types";
import { formatDate } from "../format";
import { useUnsaved } from "./unsaved";

// The Project Sizing Tool: rate 13 factors, see the Risk Exposure Score
// and category, and record any escalation.

const WEIGHT = (f: SizingFactor, r: string) =>
  r === "LOW" ? 0.07 : r === "MODERATE" ? (f.theme === "Risk" ? 0.8 : 0.4) : r === "HIGH" ? (f.theme === "Risk" ? 3.25 : 1.3) : 0;

export function sizingScore(factors: SizingFactor[], ratings: Record<string, string>) {
  const rated = factors.filter((f) => ratings[f.key]).length;
  const score = Math.round(factors.reduce((s, f) => s + WEIGHT(f, ratings[f.key]), 0) * 100) / 100;
  const category = rated < factors.length ? null : score >= 7 ? "MAJOR" : score >= 2 ? "MODERATE" : "MINOR";
  return { rated, score, category };
}

type Form = {
  pathway: string;
  businessArea: string;
  proposalAuthor: string;
  dateAssessed: string;
  assessmentStage: string;
  ratings: Record<string, string>;
  comments: Record<string, string>;
  adjustedCategory: string;
  adjustmentReason: string;
  adjustmentApprovedBy: string;
  adjustmentDate: string;
};

function toForm(d: ProjectGovernance["sizing"]): Form {
  return {
    pathway: d?.pathway ?? "STANDARD",
    businessArea: d?.businessArea ?? "",
    proposalAuthor: d?.proposalAuthor ?? "",
    dateAssessed: d?.dateAssessed?.slice(0, 10) ?? "",
    assessmentStage: d?.assessmentStage ?? "",
    ratings: { ...(d?.ratings ?? {}) },
    comments: { ...(d?.comments ?? {}) },
    adjustedCategory: d?.adjustedCategory ?? "",
    adjustmentReason: d?.adjustmentReason ?? "",
    adjustmentApprovedBy: d?.adjustmentApprovedBy ?? "",
    adjustmentDate: d?.adjustmentDate?.slice(0, 10) ?? "",
  };
}

export default function SizingCard({ projectId, data, meta, readOnly }: { projectId: string; data: ProjectGovernance; meta: GovernanceMeta; readOnly?: boolean }) {
  const [form, setForm] = useState<Form>(() => toForm(data.sizing));
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [openFactor, setOpenFactor] = useState<string | null>(null);
  useEffect(() => {
    if (!dirty) setForm(toForm(data.sizing));
  }, [data.sizing, dirty]);

  useUnsaved("sizing", dirty);
  const set = (patch: Partial<Form>) => {
    setForm((f) => ({ ...f, ...patch }));
    setDirty(true);
  };
  const live = useMemo(() => sizingScore(meta.sizingFactors, form.ratings), [meta.sizingFactors, form.ratings]);
  const rank = { MINOR: 0, MODERATE: 1, MAJOR: 2 } as Record<string, number>;
  const effective = live.category && form.adjustedCategory && rank[form.adjustedCategory] > rank[live.category] ? form.adjustedCategory : live.category;
  const themes = Array.from(new Set(meta.sizingFactors.map((f) => f.theme)));
  const standard = form.pathway === "STANDARD";

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await saveSizing(projectId, form);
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
      id="sizing"
      title="Project Sizing Tool"
      subtitle="Use at Stage 1 (Initiate) and re-run whenever scope, cost or risk changes materially. The category sets which gateways and documents apply."
      actions={
        <>
          {standard && <CategoryBadge category={effective} />}
          {!standard && <CategoryBadge category={null} pathway={form.pathway} />}
          {!readOnly && (
            <button type="button" onClick={save} disabled={!dirty || saving} className="px-3 py-1.5 text-sm rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40">
              {saving ? "Saving…" : dirty ? "Save sizing" : "Saved"}
            </button>
          )}
        </>
      }
    >
      {error && <p className="mb-3 text-sm text-red-700 dark:text-red-400">{error}</p>}
      <fieldset disabled={readOnly} className="min-w-0 space-y-4">
        <div id="sizing-details" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 scroll-mt-28">
          <Field label="Pathway">
            <Select value={form.pathway} options={meta.options.pathway} blank="Standard" onChange={(v) => set({ pathway: v || "STANDARD" })} />
          </Field>
          <Field label="Business area / team">
            <input className={inputCls} value={form.businessArea} onChange={(e) => set({ businessArea: e.target.value })} />
          </Field>
          <Field label="Proposal author">
            <input className={inputCls} value={form.proposalAuthor} onChange={(e) => set({ proposalAuthor: e.target.value })} />
          </Field>
          <Field label="Date assessed">
            <input type="date" className={inputCls} value={form.dateAssessed} onChange={(e) => set({ dateAssessed: e.target.value })} />
          </Field>
          <Field label="Assessment stage">
            <input className={inputCls} value={form.assessmentStage} placeholder="e.g. Stage 1 Initiate" onChange={(e) => set({ assessmentStage: e.target.value })} />
          </Field>
        </div>

        {!standard ? (
          <p className="text-sm rounded-lg bg-slate-50 dark:bg-slate-800/60 p-3 text-slate-600 dark:text-slate-300">
            {form.pathway === "DTF"
              ? "DTF-referred projects follow DTF's own templates for the Business Case, Gateway Reviews and Project Assurance Reviews. Use the GVW checklists only where GVW asks for something DTF doesn't (e.g. the Business Case Concept)."
              : "Emergent and urgent works follow their own pathway and don't use the sizing tool or gateway checklists."}
          </p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 px-3 py-2.5">
              <div className="text-sm">
                <span className="text-slate-500 dark:text-slate-400">Risk Exposure Score </span>
                <span className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">{live.score.toFixed(2)}</span>
              </div>
              <div className="text-sm text-slate-500 dark:text-slate-400">
                {live.rated} of {meta.sizingFactors.length} factors rated
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Minor below 2.0 · Moderate 2.0 to below 7.0 · Major 7.0 or more</div>
              {data.sizing?.updatedByName && !dirty && (
                <div className="text-xs text-slate-500 dark:text-slate-400 ml-auto">
                  Last saved by {data.sizing.updatedByName} on {formatDate(data.sizing.updatedAt)}
                </div>
              )}
            </div>

            <div id="sizing-factors" className="space-y-4 scroll-mt-28">
              {themes.map((theme) => (
                <div key={theme}>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                    {theme}
                    {theme === "Risk" && <span className="normal-case tracking-normal font-normal"> · weighted higher</span>}
                  </h3>
                  <ul className="divide-y divide-slate-100 dark:divide-slate-700/70 rounded-lg border border-slate-200 dark:border-slate-700">
                    {meta.sizingFactors.filter((f) => f.theme === theme).map((f) => {
                      const r = form.ratings[f.key] ?? "";
                      const n = meta.sizingFactors.indexOf(f) + 1;
                      const showing = openFactor === f.key;
                      const chosen = r === "LOW" ? f.low : r === "MODERATE" ? f.moderate : r === "HIGH" ? f.high : null;
                      return (
                        <li key={f.key} className="p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <button type="button" onClick={() => setOpenFactor(showing ? null : f.key)} className="text-sm font-medium text-left text-slate-800 dark:text-slate-100 hover:underline" aria-expanded={showing}>
                              {n}. {f.label}
                            </button>
                            <div className="flex items-center gap-2">
                              {r && <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">+{WEIGHT(f, r)}</span>}
                              <Segmented
                                label={f.label}
                                value={r}
                                tones={RATING_TONES}
                                options={[{ value: "LOW", label: "Low" }, { value: "MODERATE", label: "Moderate" }, { value: "HIGH", label: "High" }]}
                                onChange={(v) => {
                                  const ratings = { ...form.ratings };
                                  if (v) ratings[f.key] = v;
                                  else delete ratings[f.key];
                                  set({ ratings });
                                }}
                              />
                            </div>
                          </div>
                          {chosen && !showing && <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">{chosen}</p>}
                          {showing && (
                            <dl className="grid grid-cols-1 md:grid-cols-3 gap-2 mt-2 text-xs">
                              {(["low", "moderate", "high"] as const).map((k) => (
                                <div key={k} className={`rounded-md p-2 ${r === k.toUpperCase() ? "bg-blue-50 ring-1 ring-blue-200 dark:bg-blue-600/10 dark:ring-blue-500/30" : "bg-slate-50 dark:bg-slate-800/60"}`}>
                                  <dt className="font-semibold text-slate-700 dark:text-slate-200 capitalize">{k}</dt>
                                  <dd className="text-slate-600 dark:text-slate-300 mt-0.5">{f[k]}</dd>
                                </div>
                              ))}
                            </dl>
                          )}
                          {(showing || form.comments[f.key]) && (
                            <input
                              aria-label={`Comments on ${f.label}`}
                              placeholder="Comments"
                              className={`${inputCls} mt-2`}
                              value={form.comments[f.key] ?? ""}
                              onChange={(e) => set({ comments: { ...form.comments, [f.key]: e.target.value } })}
                            />
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>

            <div id="sizing-adjustment" className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-3 scroll-mt-28">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">Manual adjustment</h3>
                <Pill tone="slate">Escalate only</Pill>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                The Project Sponsor or Steering Committee may escalate (but not de-escalate) the category if the score understates the true risk. Record why.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <Field label="Adjusted category">
                  <Select
                    value={form.adjustedCategory}
                    blank="No change"
                    options={[{ value: "MODERATE", label: "Moderate" }, { value: "MAJOR", label: "Major" }]}
                    onChange={(v) => set({ adjustedCategory: v })}
                  />
                </Field>
                <Field label="Approved by (Sponsor / Steering Committee)">
                  <input className={inputCls} value={form.adjustmentApprovedBy} onChange={(e) => set({ adjustmentApprovedBy: e.target.value })} />
                </Field>
                <Field label="Date">
                  <input type="date" className={inputCls} value={form.adjustmentDate} onChange={(e) => set({ adjustmentDate: e.target.value })} />
                </Field>
                <Field label="Reason for adjustment" wide>
                  <textarea rows={2} className={inputCls} value={form.adjustmentReason} onChange={(e) => set({ adjustmentReason: e.target.value })} />
                </Field>
              </div>
            </div>
          </>
        )}
      </fieldset>
    </Card>
  );
}
