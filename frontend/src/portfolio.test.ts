import { describe, expect, it } from "vitest";
import { PortfolioData, summarisePortfolio } from "./portfolio";
import { buildPortfolioPdf } from "./portfolioPdf";
import type { Project } from "./types";

const project = (id: string, more: Partial<Project> = {}) =>
  ({ id, name: `Project ${id}`, status: "CONSTRUCTION", budget: "1000000", latestApprovedBudget: null, startDate: null, targetCompletionDate: null, actualCompletionDate: null, projectManager: "Sam Lee", ...more }) as Project;
const risk = (projectId: string, title: string, inherentLikelihood: string, inherentConsequence: string, more = {}) =>
  ({ id: title, projectId, title, type: "RISK", status: "OPEN", inherentLikelihood, inherentConsequence, ownerName: null, ...more }) as unknown as PortfolioData["risks"][number];
const data = (more: Partial<PortfolioData>): PortfolioData => ({ projects: [], cashFlow: [], variations: [], risks: [], eotClaims: [], milestones: [], ...more });

describe("Portfolio summary", () => {
  it("lists open projects, the ones needing attention first, with their risks and milestones", () => {
    const milestone = (id: string, projectId: string, forecastedCompletion: string | null, originalCompletion: string | null) => ({ id, projectId, taskActivity: id, forecastedCompletion, originalCompletion });
    const out = summarisePortfolio(
      data({
        projects: [project("a"), project("b"), project("done", { status: "COMPLETE" })],
        cashFlow: [{ projectId: "b", type: "FORECAST", month: "2027-01-01", amount: "1300000" }] as PortfolioData["cashFlow"],
        risks: [risk("a", "Small", "RARE", "MINOR"), risk("a", "Big", "LIKELY", "SEVERE"), risk("a", "Upside", "LIKELY", "SEVERE", { type: "OPPORTUNITY" }), risk("done", "Old", "LIKELY", "SEVERE")],
        milestones: [milestone("Later", "a", "2027-02-10T00:00:00.000Z", "2027-02-01T00:00:00.000Z"), milestone("Late", "b", null, "2026-12-01T00:00:00.000Z"), milestone("Gone", "done", "2027-01-01T00:00:00.000Z", null)],
      }),
      new Date(2026, 11, 22)
    );
    expect(out.projects.map((p) => [p.project.id, p.health.overall, p.budget, p.forecast])).toEqual([["a", "RED", 1000000, null], ["b", "RED", 1000000, 1300000]]);
    expect(out.risks.map((r) => r.title)).toEqual(["Big", "Small"]);
    expect(out.milestones).toMatchObject([{ name: "Later", late: false, moved: 9 }, { name: "Late", late: true, moved: 0 }]);
  });

  it("is always one page", () => {
    for (const n of [0, 1, 12, 200]) {
      const pdf = buildPortfolioPdf(summarisePortfolio(data({ projects: Array.from({ length: n }, (_, i) => project(String(i), { name: `Pipeline renewal ${"long name ".repeat(20)}` })) })));
      expect(pdf.getNumberOfPages()).toBe(1);
    }
  });
});
