import { Prisma } from "@prisma/client";
import { prisma } from "../prisma";
import { summariseGateways } from "./gateways";
import { runAudit, auditScore } from "./audit";

// Loads what the gateway and audit checklists read, for one project or
// all of them, and works out the results.
const include = {
  sizing: true,
  gatewayAssessments: true,
  gatewayDocuments: true,
  benefits: { select: { id: true } },
  lessonsLearned: { select: { title: true, ownerName: true, dueDate: true, periscopeRef: true } },
  monthlyReports: { select: { reportingMonth: true, loggedAt: true, projectPhase: true, currentStatus: true, content: true }, orderBy: { reportingMonth: "desc" as const }, take: 1 },
  cashFlowEntries: { select: { month: true, type: true, amount: true } },
  milestones: { select: { taskActivity: true, originalCompletion: true, forecastedCompletion: true, actualCompletion: true, notes: true } },
  contracts: { select: { id: true, partyName: true, contractNumber: true, contractValue: true, approvedBudget: true, budgetApprovalRef: true, status: true } },
  variations: { select: { title: true, reference: true, status: true, costImpact: true, contractId: true, fundedFrom: true, approvalReference: true } },
  risks: true,
  stakeholders: true,
  qualityRequirements: true,
  sqeRecords: { where: { category: "QUALITY" as const }, select: { title: true, status: true, correctiveAction: true } },
  landIssues: { select: { landowner: true, status: true, targetResolutionDate: true } },
  auditChecks: true,
} satisfies Prisma.ProjectInclude;

type Loaded = Prisma.ProjectGetPayload<{ include: typeof include }>;

function evaluate(p: Loaded, now: Date) {
  const gateways = summariseGateways({
    status: p.status,
    sizing: p.sizing,
    assessments: p.gatewayAssessments,
    documents: p.gatewayDocuments,
    benefitCount: p.benefits.length,
    lessonCount: p.lessonsLearned.length,
  });
  const checks = runAudit({
    now,
    project: p,
    reports: p.monthlyReports,
    cashFlow: p.cashFlowEntries,
    milestones: p.milestones,
    contracts: p.contracts,
    variations: p.variations,
    risks: p.risks,
    stakeholders: p.stakeholders,
    qualityRequirements: p.qualityRequirements,
    qualityRecords: p.sqeRecords,
    landIssues: p.landIssues,
    lessons: p.lessonsLearned,
    benefitCount: p.benefits.length,
    gateways,
    overrides: p.auditChecks,
  });
  return { gateways, checks, score: auditScore(checks) };
}

export async function loadProjectGovernance(projectId: string, now = new Date()) {
  const p = await prisma.project.findUnique({ where: { id: projectId }, include });
  if (!p) return null;
  return { project: p, ...evaluate(p, now) };
}

export async function loadPortfolioGovernance(now = new Date()) {
  const projects = await prisma.project.findMany({ include, orderBy: { name: "asc" } });
  return projects.map((p) => {
    const { gateways, checks, score } = evaluate(p, now);
    return {
      id: p.id,
      name: p.name,
      projectNumber: p.projectNumber,
      bpRefNo: p.bpRefNo,
      projectManager: p.projectManager,
      status: p.status,
      gateways: { ...gateways, documents: undefined },
      sizingUpdatedAt: p.sizing?.updatedAt ?? null,
      audit: {
        ...score,
        todo: checks.filter((c) => c.state === "TODO").map((c) => ({ key: c.key, group: c.group, label: c.label })),
        groups: groupScores(checks),
      },
    };
  });
}

function groupScores(checks: ReturnType<typeof runAudit>) {
  const groups: Record<string, { done: number; total: number }> = {};
  for (const c of checks) {
    const g = (groups[c.group] ??= { done: 0, total: 0 });
    if (c.state === "NA") continue;
    g.total++;
    if (c.state === "DONE") g.done++;
  }
  return groups;
}
