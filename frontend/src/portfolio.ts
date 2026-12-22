// The figures behind the one-page portfolio summary (portfolioPdf.ts) and
// the Reports page's workbook, worked out the same way as the dashboard.

import { batched } from "./batch";
import { getAllCashFlowEntries, getAllEotClaims, getAllRisks, getAllVariations, getProjects, getUpcomingMilestones } from "./api";
import { expenditureToDate, forecastAtCompletion } from "./cashflow";
import { revisedCompletionDate } from "./eot";
import { ProjectHealth, computeProjectHealth } from "./health";
import { riskScore } from "./riskScoring";
import { CLOSED_STATUSES } from "./statusMeta";
import { CashFlowEntry, EotClaim, Project, Risk, Slim, UpcomingMilestone, Variation } from "./types";
import { effectiveBudget } from "./variations";

export interface PortfolioProject {
  project: Project;
  health: ProjectHealth;
  budget: number | null;
  spent: number;
  forecast: number | null; // null when no cash flow has been entered
  completion: string | null;
}

export interface Portfolio {
  projects: PortfolioProject[]; // the ones needing most attention first
  risks: { title: string; project: string; score: number; owner: string | null }[];
  milestones: { name: string; project: string; date: string; late: boolean; moved: number }[];
}

export interface PortfolioData {
  projects: Project[];
  cashFlow: CashFlowEntry[];
  variations: Slim<Variation>[];
  risks: Slim<Risk>[];
  eotClaims: Slim<EotClaim>[];
  milestones: UpcomingMilestone[];
}

const DAY = 86_400_000;
const SEVERITY = { RED: 0, AMBER: 1, GREEN: 2 };

export function summarisePortfolio(data: PortfolioData, today = new Date()): Portfolio {
  const open = data.projects.filter((p) => !CLOSED_STATUSES.includes(p.status));
  const names = new Map(open.map((p) => [p.id, p.name]));
  const of = <T extends { projectId: string }>(list: T[], id: string) => list.filter((x) => x.projectId === id);

  const projects = open
    .map((project): PortfolioProject => {
      const entries = of(data.cashFlow, project.id);
      const variations = of(data.variations, project.id);
      const claims = of(data.eotClaims, project.id);
      return {
        project,
        health: computeProjectHealth(project, entries, variations, of(data.risks, project.id), claims),
        budget: effectiveBudget(project, variations),
        spent: expenditureToDate(entries),
        forecast: entries.length ? forecastAtCompletion(entries) : null,
        completion: project.actualCompletionDate ?? revisedCompletionDate(project, claims),
      };
    })
    .sort((a, b) => SEVERITY[a.health.overall] - SEVERITY[b.health.overall] || a.project.name.localeCompare(b.project.name, undefined, { numeric: true }));

  const risks = data.risks
    .filter((r) => r.type === "RISK" && r.status !== "CLOSED" && names.has(r.projectId))
    .map((r) => ({ title: r.title, project: names.get(r.projectId)!, score: riskScore(r.inherentLikelihood, r.inherentConsequence), owner: r.ownerName }))
    .sort((a, b) => b.score - a.score);

  const start = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const milestones = data.milestones
    .flatMap((m) => {
      const date = m.forecastedCompletion ?? m.originalCompletion;
      if (!date || !names.has(m.projectId)) return [];
      const moved = m.forecastedCompletion && m.originalCompletion ? Math.round((Date.parse(m.forecastedCompletion) - Date.parse(m.originalCompletion)) / DAY) : 0;
      return [{ name: m.taskActivity, project: names.get(m.projectId)!, date, late: Date.parse(date) < start, moved }];
    })
    // What's coming up first, then what's overdue, the most recent first.
    .sort((a, b) => Number(a.late) - Number(b.late) || (a.late ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)));

  return { projects, risks, milestones };
}

export async function loadPortfolioData(): Promise<PortfolioData> {
  const [projects, cashFlow, variations, risks, eotClaims, milestones] = await batched(() =>
    Promise.all([getProjects(), getAllCashFlowEntries(), getAllVariations(), getAllRisks(), getAllEotClaims(), getUpcomingMilestones()])
  );
  return { projects, cashFlow, variations, risks, eotClaims, milestones };
}
