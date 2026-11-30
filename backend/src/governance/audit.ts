import { GatewaySummary } from "./gateways";

// The Auditing Checklist: what GVW's Project Workbook v7 expects a project
// to have on record, checked against the project's own data. Each check
// says what's missing and links to where it's fixed. A person can mark a
// check done (with a note) or not applicable when the dashboard can't tell.

export type CheckState = "DONE" | "TODO" | "NA";

export interface AuditCheckResult {
  key: string;
  group: string;
  label: string;
  state: CheckState;
  detail: string; // what's missing, or what was found
  tab: string; // the project tab to fix it on
  section?: string; // the section on that tab
  fromPhase?: number; // only expected from this phase on
  override?: { status: string; note: string | null; by: string; at: Date };
  auto: CheckState; // what the data says, before any override
}

export const AUDIT_GROUPS = [
  { key: "info", label: "Project information" },
  { key: "reporting", label: "Monthly reporting" },
  { key: "budget", label: "Budget & cash flow" },
  { key: "schedule", label: "Schedule" },
  { key: "contracts", label: "Contracts & variations" },
  { key: "risk", label: "Risk register" },
  { key: "stakeholders", label: "Stakeholder engagement" },
  { key: "quality", label: "Quality" },
  { key: "land", label: "Land dealings" },
  { key: "gateways", label: "Gateways" },
];

type Num = number | string | { toString(): string } | null | undefined;
const num = (v: Num) => (v === null || v === undefined || v === "" ? null : Number(v.toString()));
const has = (v: unknown) => typeof v === "string" ? v.trim() !== "" && v.trim() !== "-" : v !== null && v !== undefined;

const LIKELIHOOD: Record<string, number> = { RARE: 1, UNLIKELY: 2, POSSIBLE: 3, LIKELY: 4, ALMOST_CERTAIN: 5 };
const CONSEQUENCE: Record<string, number> = { INSIGNIFICANT: 1, MINOR: 2, MODERATE: 3, MAJOR: 4, SEVERE: 5 };
const BAND_RANK: Record<string, number> = { Low: 0, Medium: 1, High: 2, Critical: 3 };
export function riskBand(likelihood: string, consequence: string): string {
  const score = (LIKELIHOOD[likelihood] ?? 0) * (CONSEQUENCE[consequence] ?? 0);
  return score >= 16 ? "Critical" : score >= 10 ? "High" : score >= 5 ? "Medium" : "Low";
}
const FREQUENCY_DAYS: Record<string, number> = { Weekly: 7, Fortnightly: 14, Monthly: 31, Quarterly: 92 };
const ENGAGEMENT_RANK: Record<string, number> = { Unaware: 0, Resistant: 1, Neutral: 2, Supportive: 3, Leading: 4 };

export interface AuditInput {
  now: Date;
  project: {
    id: string;
    name: string;
    status: string;
    bpRefNo: string | null;
    projectNumber: string | null;
    projectManager: string | null;
    projectDirector: string | null;
    projectSponsor: string | null;
    budget: Num;
    latestApprovedBudget: Num;
    contingency: Num;
    targetCompletionDate: Date | null;
  };
  reports: { reportingMonth: Date; loggedAt: Date | null; projectPhase: string; currentStatus: string; content: unknown }[];
  cashFlow: { month: Date; type: string; amount: Num }[];
  milestones: { taskActivity: string; originalCompletion: Date | null; forecastedCompletion: Date | null; actualCompletion: Date | null; notes: string | null }[];
  contracts: { id: string; partyName: string; contractNumber: string | null; contractValue: Num; approvedBudget: Num; budgetApprovalRef: string | null; status: string }[];
  variations: { title: string; reference: string | null; status: string; costImpact: Num; contractId: string | null; fundedFrom: string | null; approvalReference: string | null }[];
  risks: {
    title: string; status: string; ownerName: string | null; existingControls: string | null; targetLevel: string | null;
    inherentLikelihood: string; inherentConsequence: string; residualLikelihood: string | null; residualConsequence: string | null;
    treatmentStrategy: string | null; mitigation: string | null; treatmentOwner: string | null;
    reviewFrequency: string | null; lastReviewedAt: Date | null;
  }[];
  stakeholders: { name: string; interest: number | null; influence: number | null; currentEngagement: string | null; desiredEngagement: string | null; engagementActions: string | null; engagementOwner: string | null }[];
  qualityRequirements: { deliverable: string; status: string; acceptanceCriteria: string | null; evidenceRequired: string | null; ownerName: string | null; reviewer: string | null }[];
  qualityRecords: { title: string; status: string; correctiveAction: string | null }[];
  landIssues: { landowner: string; status: string; targetResolutionDate: Date | null }[];
  lessons: { title: string; ownerName: string | null; dueDate: Date | null; periscopeRef: string | null }[];
  benefitCount: number;
  gateways: GatewaySummary;
  overrides: { checkKey: string; status: string; note: string | null; updatedByName: string; updatedAt: Date }[];
}

const monthKey = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
function names(list: string[], max = 3) {
  return list.length <= max ? list.join(", ") : `${list.slice(0, max).join(", ")} and ${list.length - max} more`;
}
function missing(parts: [boolean, string][]): string[] {
  return parts.filter(([ok]) => !ok).map(([, label]) => label);
}

export function runAudit(input: AuditInput): AuditCheckResult[] {
  const { project: p, now } = input;
  const phase = input.gateways.phase;
  const closed = ["COMPLETE", "CANCELLED"].includes(p.status);
  const out: Omit<AuditCheckResult, "auto" | "override">[] = [];
  const add = (c: Omit<AuditCheckResult, "auto" | "override">) => out.push(c);

  // The month the latest report should cover: last month.
  const lastMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const reports = [...input.reports].sort((a, b) => b.reportingMonth.getTime() - a.reportingMonth.getTime());
  const latest = reports[0];
  const content = (latest?.content ?? {}) as Record<string, unknown>;

  // ---- Project information
  {
    const gaps = missing([
      [has(p.bpRefNo) || has(p.projectNumber), "BP ref. no."],
      [has(p.projectManager), "project manager"],
      [has(p.projectDirector), "project director"],
      [has(p.projectSponsor), "project sponsor"],
    ]);
    add({ key: "info.details", group: "info", label: "Project details recorded (BP ref., manager, director, sponsor)", state: gaps.length ? "TODO" : "DONE",
      detail: gaps.length ? `Missing: ${gaps.join(", ")}` : "All recorded", tab: "overview", section: "details" });
  }

  // ---- Monthly reporting
  {
    const current = reports.find((r) => monthKey(r.reportingMonth) >= monthKey(lastMonth));
    add({ key: "reporting.current", group: "reporting", label: "Monthly report prepared for last month", state: closed ? "NA" : current ? "DONE" : "TODO",
      detail: current ? `Report for ${current.reportingMonth.toLocaleDateString("en-AU", { month: "long", year: "numeric", timeZone: "UTC" })}` : latest ? `Latest report is ${latest.reportingMonth.toLocaleDateString("en-AU", { month: "long", year: "numeric", timeZone: "UTC" })}` : "No monthly reports yet",
      tab: "monthly-reporting" });
    add({ key: "reporting.logged", group: "reporting", label: "Latest monthly report logged", state: !latest ? "TODO" : latest.loggedAt ? "DONE" : "TODO",
      detail: !latest ? "No monthly reports yet" : latest.loggedAt ? "Logged" : "Not logged yet", tab: "monthly-reporting" });
    if (latest) {
      const titles = missing([
        [has(latest.projectPhase), "project phase"],
        [has(latest.currentStatus), "current status"],
        [has(content.projectDirectorTitle), "director's title"],
        [has(content.projectSponsorTitle), "sponsor's title"],
      ]);
      add({ key: "reporting.status", group: "reporting", label: "Phase, current status and role titles filled in", state: titles.length ? "TODO" : "DONE",
        detail: titles.length ? `Missing: ${titles.join(", ")}` : "Filled in", tab: "monthly-reporting" });
      const risks = Array.isArray(content.risks) ? (content.risks as { category: string; health: string; comments: string }[]) : [];
      const unexplained = risks.filter((r) => (r.health === "Yellow" || r.health === "Red") && !has(r.comments)).map((r) => r.category);
      const healthGaps = missing([
        [content.budgetHealth === "Green" || has(content.budgetComments), "budget health comment"],
        [content.scheduleHealth === "Green" || has(content.scheduleComments), "program health comment"],
      ]);
      const gaps = [...healthGaps, ...unexplained.map((c) => `${c} risk comment`)];
      add({ key: "reporting.health", group: "reporting", label: "Yellow and red health ratings explained", state: gaps.length ? "TODO" : "DONE",
        detail: gaps.length ? `Missing: ${names(gaps)}` : "Every yellow or red rating has a comment", tab: "monthly-reporting" });
      const docs = Array.isArray(content.documents) ? (content.documents as { description: string; reference: string }[]) : [];
      const needed = docs.slice(0, 3).filter((d) => !has(d.reference)).map((d) => d.description);
      add({ key: "reporting.documents", group: "reporting", label: "Related documents referenced (business case, amendment advice, board papers)", state: needed.length ? "TODO" : "DONE",
        detail: needed.length ? `No TRIM reference for: ${names(needed)}` : "TRIM references recorded", tab: "monthly-reporting" });
    }
  }

  // ---- Budget & cash flow
  {
    add({ key: "budget.original", group: "budget", label: "Original budget recorded", state: num(p.budget) !== null ? "DONE" : "TODO",
      detail: num(p.budget) !== null ? "Recorded" : "No original budget", tab: "overview", section: "details" });
    const approvedGaps = missing([
      [num(p.latestApprovedBudget) !== null, "latest approved budget"],
      [has(content.budgetApprovalDoc), "budget approval TRIM reference"],
    ]);
    add({ key: "budget.approved", group: "budget", label: "Approved budget and its approval document", state: approvedGaps.length ? "TODO" : "DONE",
      detail: approvedGaps.length ? `Missing: ${approvedGaps.join(", ")}` : `Approval ${String(content.budgetApprovalDoc)}`, tab: "monthly-reporting" });
    add({ key: "budget.businessCase", group: "budget", label: "Business case document referenced", state: has(content.businessCaseDoc) ? "DONE" : "TODO",
      detail: has(content.businessCaseDoc) ? String(content.businessCaseDoc) : "No business case TRIM reference in the monthly report", tab: "monthly-reporting" });
    add({ key: "budget.contingency", group: "budget", label: "Included contingency recorded", state: num(p.contingency) !== null || num(content.approvedContingency as Num) !== null ? "DONE" : "TODO",
      detail: num(p.contingency) !== null || num(content.approvedContingency as Num) !== null ? "Recorded" : "No contingency recorded", tab: "overview", section: "details" });
    const actuals = input.cashFlow.filter((e) => e.type === "ACTUAL");
    const latestActual = actuals.map((e) => monthKey(e.month)).sort().pop();
    add({ key: "budget.actuals", group: "budget", label: "Actual spend entered up to last month", fromPhase: 2,
      state: closed ? "NA" : latestActual && latestActual >= monthKey(lastMonth) ? "DONE" : "TODO",
      detail: latestActual ? `Actuals entered to ${latestActual}` : "No actual spend entered", tab: "budget", section: "cash-flow" });
    const forecasts = input.cashFlow.filter((e) => e.type === "FORECAST" && monthKey(e.month) > monthKey(lastMonth));
    add({ key: "budget.forecast", group: "budget", label: "Forecast to complete entered", state: closed ? "NA" : forecasts.length ? "DONE" : "TODO",
      detail: forecasts.length ? `${forecasts.length} future month${forecasts.length === 1 ? "" : "s"} forecast` : "No forecast for the months ahead", tab: "budget", section: "cash-flow" });
    add({ key: "budget.corporatePlan", group: "budget", label: "This financial year's corporate plan amount entered", state: closed ? "NA" : num(content.corporatePlanApproved as Num) !== null ? "DONE" : "TODO",
      detail: num(content.corporatePlanApproved as Num) !== null ? "Entered in the monthly report" : "Not in the latest monthly report", tab: "monthly-reporting" });
  }

  // ---- Schedule
  {
    const ms = input.milestones;
    const undated = ms.filter((m) => !m.originalCompletion || !(m.forecastedCompletion || m.actualCompletion)).map((m) => m.taskActivity);
    add({ key: "schedule.milestones", group: "schedule", label: "Milestones have original and forecast (or actual) dates", state: !ms.length ? "TODO" : undated.length ? "TODO" : "DONE",
      detail: !ms.length ? "No milestones yet" : undated.length ? `Missing dates: ${names(undated)}` : `${ms.length} milestones dated`, tab: "schedule", section: "milestones" });
    add({ key: "schedule.target", group: "schedule", label: "Approved completion target set", state: p.targetCompletionDate ? "DONE" : "TODO",
      detail: p.targetCompletionDate ? "Set" : "No approved completion target", tab: "overview", section: "details" });
    const moved = ms.filter((m) => m.originalCompletion && m.forecastedCompletion && monthKey(m.originalCompletion) !== monthKey(m.forecastedCompletion) && !has(m.notes)).map((m) => m.taskActivity);
    add({ key: "schedule.notes", group: "schedule", label: "Changed milestone dates explained (with TRIM ref. for approved changes)", state: !ms.length ? "NA" : moved.length ? "TODO" : "DONE",
      detail: !ms.length ? "No milestones yet" : moved.length ? `No note for: ${names(moved)}` : "Every moved date has a note", tab: "schedule", section: "milestones" });
  }

  // ---- Contracts & variations
  {
    const contracts = input.contracts.filter((c) => c.status !== "TERMINATED");
    const gaps = contracts.flatMap((c) => {
      const m = missing([
        [has(c.contractNumber), "number"],
        [num(c.contractValue) !== null, "contract sum"],
        [num(c.approvedBudget) !== null, "approved budget"],
        [has(c.budgetApprovalRef), "budget approval TRIM ref."],
      ]);
      return m.length ? [`${c.partyName} (${m.join(", ")})`] : [];
    });
    add({ key: "contracts.details", group: "contracts", label: "Contracts have number, sum, approved budget and approval reference", fromPhase: 3,
      state: !contracts.length ? (phase < 4 ? "NA" : "TODO") : gaps.length ? "TODO" : "DONE",
      detail: !contracts.length ? "No contracts recorded" : gaps.length ? `Missing: ${names(gaps, 2)}` : `${contracts.length} contract${contracts.length === 1 ? "" : "s"} complete`, tab: "budget", section: "contracts" });
    const vgaps = input.variations.filter((v) => v.status !== "REJECTED").flatMap((v) => {
      const m = missing([
        [!!v.contractId || input.contracts.length === 0, "contract"],
        [has(v.fundedFrom), "funded from"],
        [v.status !== "APPROVED" || has(v.approvalReference), "delegate approval ref."],
      ]);
      return m.length ? [`${v.reference || v.title} (${m.join(", ")})`] : [];
    });
    add({ key: "contracts.variations", group: "contracts", label: "Variations show their contract, funding item and delegate approval", state: !input.variations.length ? "NA" : vgaps.length ? "TODO" : "DONE",
      detail: !input.variations.length ? "No variations" : vgaps.length ? `Missing: ${names(vgaps, 2)}` : "Complete", tab: "budget", section: "variations" });
    const over = contracts.filter((c) => {
      const budget = num(c.approvedBudget);
      if (budget === null) return false;
      const approved = input.variations.filter((v) => v.contractId === c.id && v.status === "APPROVED").reduce((s, v) => s + (num(v.costImpact) ?? 0), 0);
      return (num(c.contractValue) ?? 0) + approved > budget + 0.5;
    }).map((c) => c.partyName);
    add({ key: "contracts.budget", group: "contracts", label: "Contract sums with approved variations stay within approved contract budgets",
      state: !contracts.some((c) => num(c.approvedBudget) !== null) ? "NA" : over.length ? "TODO" : "DONE",
      detail: !contracts.some((c) => num(c.approvedBudget) !== null) ? "No approved contract budgets recorded" : over.length ? `Over budget: ${names(over)}` : "Within budget", tab: "budget", section: "contracts" });
  }

  // ---- Risk register (identify from Stage 1, assess from 2, monitor from 3)
  {
    const open = input.risks.filter((r) => r.status !== "CLOSED");
    add({ key: "risk.identified", group: "risk", label: "Risks identified", state: input.risks.length ? "DONE" : "TODO",
      detail: input.risks.length ? `${open.length} open of ${input.risks.length}` : "No risks recorded", tab: "quality", section: "risks" });
    const assess = open.filter((r) => !has(r.ownerName) || !has(r.existingControls) || !has(r.targetLevel)).map((r) => r.title);
    add({ key: "risk.assessed", group: "risk", label: "Open risks have an owner, existing controls and a target level", fromPhase: 2,
      state: !open.length ? "NA" : assess.length ? "TODO" : "DONE", detail: !open.length ? "No open risks" : assess.length ? `Incomplete: ${names(assess)}` : "Complete", tab: "quality", section: "risks" });
    const needTreatment = open.filter((r) => has(r.targetLevel) && BAND_RANK[riskBand(r.inherentLikelihood, r.inherentConsequence)] > (BAND_RANK[r.targetLevel!] ?? 9));
    const untreated = needTreatment.filter((r) => !has(r.treatmentStrategy) || !has(r.mitigation) || !has(r.treatmentOwner) || !r.residualLikelihood || !r.residualConsequence).map((r) => r.title);
    add({ key: "risk.treated", group: "risk", label: "Risks above their target have a treatment, owner and residual rating", fromPhase: 2,
      state: !needTreatment.length ? "NA" : untreated.length ? "TODO" : "DONE",
      detail: !needTreatment.length ? "No open risk is above its target level" : untreated.length ? `Incomplete: ${names(untreated)}` : "Complete", tab: "quality", section: "risks" });
    const stale = open.filter((r) => {
      if (!r.lastReviewedAt) return true;
      const days = FREQUENCY_DAYS[r.reviewFrequency ?? "Monthly"] ?? 31;
      return now.getTime() - r.lastReviewedAt.getTime() > days * 86400000;
    }).map((r) => r.title);
    add({ key: "risk.reviewed", group: "risk", label: "Open risks reviewed as often as their review frequency", fromPhase: 3,
      state: !open.length ? "NA" : stale.length ? "TODO" : "DONE", detail: !open.length ? "No open risks" : stale.length ? `Review due: ${names(stale)}` : "All reviewed on time", tab: "quality", section: "risks" });
  }

  // ---- Stakeholders
  {
    const s = input.stakeholders;
    const unrated = s.filter((x) => x.interest === null || x.influence === null).map((x) => x.name);
    add({ key: "stakeholders.assessed", group: "stakeholders", label: "Stakeholders identified with interest and influence", state: !s.length ? "TODO" : unrated.length ? "TODO" : "DONE",
      detail: !s.length ? "No stakeholders recorded" : unrated.length ? `Not rated: ${names(unrated)}` : `${s.length} rated`, tab: "overview", section: "stakeholders" });
    const planGaps = s.filter((x) => {
      if (!has(x.currentEngagement) || !has(x.desiredEngagement)) return true;
      const behind = (ENGAGEMENT_RANK[x.currentEngagement!] ?? 0) < (ENGAGEMENT_RANK[x.desiredEngagement!] ?? 0);
      return behind && (!has(x.engagementActions) || !has(x.engagementOwner));
    }).map((x) => x.name);
    add({ key: "stakeholders.plan", group: "stakeholders", label: "Engagement planned (current vs desired, actions and owner)", state: !s.length ? "TODO" : planGaps.length ? "TODO" : "DONE",
      detail: !s.length ? "No stakeholders recorded" : planGaps.length ? `Incomplete: ${names(planGaps)}` : "Complete", tab: "overview", section: "stakeholders" });
  }

  // ---- Quality
  {
    const q = input.qualityRequirements;
    const gaps = q.filter((x) => !has(x.acceptanceCriteria) || !has(x.evidenceRequired) || !has(x.ownerName) || !has(x.reviewer)).map((x) => x.deliverable);
    add({ key: "quality.plan", group: "quality", label: "Quality plan: deliverables with acceptance criteria, evidence, owner and reviewer", fromPhase: 3,
      state: !q.length ? "TODO" : gaps.length ? "TODO" : "DONE", detail: !q.length ? "No quality plan items" : gaps.length ? `Incomplete: ${names(gaps)}` : `${q.length} items`, tab: "quality", section: "quality-plan" });
    const rejected = q.filter((x) => x.status === "REJECTED").map((x) => x.deliverable);
    const openNcr = input.qualityRecords.filter((r) => r.status !== "CLOSED" && !has(r.correctiveAction)).map((r) => r.title);
    const issues = [...rejected.map((d) => `${d} rejected`), ...openNcr.map((t) => `${t} has no corrective action`)];
    add({ key: "quality.ncr", group: "quality", label: "Non-conformances have corrective actions and rejected deliverables are dealt with",
      state: !q.length && !input.qualityRecords.length ? "NA" : issues.length ? "TODO" : "DONE",
      detail: !q.length && !input.qualityRecords.length ? "No quality items or non-conformances" : issues.length ? names(issues, 2) : "Nothing outstanding", tab: "quality", section: "sqe" });
  }

  // ---- Land dealings
  {
    const open = input.landIssues.filter((l) => l.status !== "RESOLVED");
    const late = open.filter((l) => !l.targetResolutionDate || l.targetResolutionDate.getTime() < now.getTime()).map((l) => l.landowner);
    add({ key: "land.issues", group: "land", label: "Open land issues have a target date that hasn't passed",
      state: !input.landIssues.length ? "NA" : late.length ? "TODO" : "DONE",
      detail: !input.landIssues.length ? "No land issues recorded" : late.length ? `Overdue or undated: ${names(late)}` : `${open.length} open, on track`, tab: "site", section: "land-issues" });
  }

  // ---- Gateways
  {
    const g = input.gateways;
    add({ key: "gateways.sizing", group: "gateways", label: "Project sized with the Project Sizing Tool", state: g.sizingComplete ? "DONE" : "TODO",
      detail: g.pathway !== "STANDARD" ? (g.pathway === "DTF" ? "DTF-referred: follows DTF's own process" : "Emergent works: own pathway") : g.category ? `${g.category[0]}${g.category.slice(1).toLowerCase()} (score ${g.score})` : `${g.rated} of 13 factors rated`,
      tab: "gateways", section: "sizing" });
    const due = g.gateways.filter((x) => x.requirement === "required" && x.gateway < g.phase && x.state !== "ENDORSED").map((x) => `Gateway ${x.gateway}`);
    add({ key: "gateways.endorsed", group: "gateways", label: "Gateways passed so far are endorsed", state: due.length ? "TODO" : "DONE",
      detail: due.length ? `Not endorsed: ${due.join(", ")}` : "Up to date", tab: "gateways", section: "assessments" });
    const docGap = g.docsDueRequired - g.docsDueComplete;
    add({ key: "gateways.documents", group: "gateways", label: "Phase Document Tracker complete to the current phase", state: docGap ? "TODO" : "DONE",
      detail: docGap ? `${docGap} required document${docGap === 1 ? "" : "s"} to go` : `${g.docsDueComplete} of ${g.docsDueRequired} complete`, tab: "gateways", section: "documents" });
    const lessonGaps = input.lessons.filter((l) => !has(l.ownerName) || !l.dueDate).map((l) => l.title);
    const closeGaps = [
      ...(input.benefitCount ? [] : ["no benefits recorded"]),
      ...(input.lessons.length ? [] : ["no lessons recorded"]),
      ...lessonGaps.map((t) => `${t} needs an owner and due date`),
    ];
    add({ key: "gateways.close", group: "gateways", label: "Benefits and lessons recorded at close (lessons with owner and due date)", fromPhase: 6,
      state: closeGaps.length ? "TODO" : "DONE", detail: closeGaps.length ? names(closeGaps, 2) : "Recorded", tab: "gateways", section: "benefits" });
  }

  const overrides = new Map(input.overrides.map((o) => [o.checkKey, o]));
  return out.map((c) => {
    const notYet = c.fromPhase !== undefined && phase < c.fromPhase && c.state === "TODO";
    const auto: CheckState = notYet ? "NA" : c.state;
    const o = overrides.get(c.key);
    const state: CheckState = o ? (o.status === "NOT_APPLICABLE" ? "NA" : "DONE") : auto;
    const detail = notYet ? `Not needed until phase ${c.fromPhase}. ${c.detail}` : c.detail;
    return { ...c, detail, auto, state, override: o ? { status: o.status, note: o.note, by: o.updatedByName, at: o.updatedAt } : undefined };
  });
}

export function auditScore(checks: AuditCheckResult[]) {
  const counted = checks.filter((c) => c.state !== "NA");
  const done = counted.filter((c) => c.state === "DONE").length;
  return { done, total: counted.length, percent: counted.length ? Math.round((done / counted.length) * 100) : 100 };
}
