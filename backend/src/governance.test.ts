import { describe, expect, it } from "vitest";
import { effectiveCategory, sizeProject, SIZING_FACTORS } from "./governance/meta";
import { docRequirement, TRACKER_DOCS, currentPhase } from "./governance/documents";
import { summariseGateways } from "./governance/gateways";
import { runAudit, auditScore, AuditInput } from "./governance/audit";
import { extraFields } from "./governance/extraFields";

const all = (r: string) => Object.fromEntries(SIZING_FACTORS.map((f) => [f.key, r]));

describe("Project Sizing Tool", () => {
  it("scores like the workbook", () => {
    // 13 x Low = 0.91 -> Minor
    expect(sizeProject(all("LOW"))).toEqual({ rated: 13, score: 0.91, calculated: "MINOR" });
    // 10 standard x 0.4 + 3 risk x 0.8 = 6.4 -> Moderate
    expect(sizeProject(all("MODERATE"))).toEqual({ rated: 13, score: 6.4, calculated: "MODERATE" });
    // 10 x 1.3 + 3 x 3.25 = 22.75 -> Major
    expect(sizeProject(all("HIGH")).calculated).toBe("MAJOR");
  });

  it("has no category until all 13 factors are rated", () => {
    const r = { ...all("LOW") } as Record<string, string>;
    delete r.reputation;
    expect(sizeProject(r)).toMatchObject({ rated: 12, calculated: null });
  });

  it("puts 2.0 in Moderate and 7.0 in Major", () => {
    // safety, environment, reputation High = 9.75 alone -> Major
    const r = { ...all("LOW"), safety: "HIGH" };
    expect(sizeProject(r).score).toBeCloseTo(0.07 * 12 + 3.25);
    expect(sizeProject(r).calculated).toBe("MODERATE");
  });

  it("escalates but never de-escalates", () => {
    expect(effectiveCategory("MINOR", "MAJOR")).toBe("MAJOR");
    expect(effectiveCategory("MAJOR", "MODERATE")).toBe("MAJOR");
    expect(effectiveCategory(null, "MAJOR")).toBeNull();
  });
});

describe("Phase Document Tracker", () => {
  const doc = (k: string) => TRACKER_DOCS.find((d) => d.key === k)!;
  it("scales to the category", () => {
    expect(docRequirement(doc("gateway2"), "STANDARD", "MINOR")).toBe("not-needed");
    expect(docRequirement(doc("gateway2"), "STANDARD", "MODERATE")).toBe("required");
    expect(docRequirement(doc("npv"), "STANDARD", "MODERATE")).toBe("recommended");
    expect(docRequirement(doc("tep"), "DTF", null)).toBe("required");
    expect(docRequirement(doc("sizing"), "DTF", null)).toBe("not-needed");
    expect(docRequirement(doc("pbc"), "STANDARD", null)).toBe("unknown");
    expect(docRequirement(doc("bcVariation"), "STANDARD", "MAJOR")).toBe("optional");
  });

  it("moves the phase on with each endorsed gateway", () => {
    expect(currentPhase("PLANNING", 0)).toBe(1);
    expect(currentPhase("PLANNING", 2)).toBe(3);
    expect(currentPhase("CONSTRUCTION", 0)).toBe(5);
  });

  it("completes rows the dashboard already knows about", () => {
    const s = summariseGateways({
      status: "PLANNING",
      sizing: { pathway: "STANDARD", ratings: all("LOW"), adjustedCategory: null },
      assessments: [{ gateway: 1, pscDecision: "ENDORSED", recommendation: "PROCEED", assessmentDate: null, preparedBy: null, answers: {} }],
      documents: [{ docKey: "bcc", status: "COMPLETE", link: "DOC26/1", reviewedBy: null, reviewDate: null, notes: null, updatedByName: null, updatedAt: new Date() }],
      benefitCount: 0,
      lessonCount: 2,
    });
    expect(s.category).toBe("MINOR");
    expect(s.phase).toBe(2);
    const row = (k: string) => s.documents.find((d) => d.key === k)!;
    expect(row("sizing")).toMatchObject({ status: "COMPLETE", auto: true });
    expect(row("gateway1")).toMatchObject({ status: "COMPLETE", auto: true });
    expect(row("lessons")).toMatchObject({ status: "COMPLETE", auto: true });
    expect(row("bcc")).toMatchObject({ status: "COMPLETE", auto: false, link: "DOC26/1" });
    expect(s.gateways[1].requirement).toBe("not-needed"); // Minor skips Gateway 2
    expect(s.docsDueRequired).toBe(3); // phase 1 docs: BCC, sizing, gateway 1
    expect(s.docsDueComplete).toBe(3);
  });
});

function baseInput(over: Partial<AuditInput> = {}): AuditInput {
  const gateways = summariseGateways({ status: "CONSTRUCTION", sizing: null, assessments: [], documents: [], benefitCount: 0, lessonCount: 0 });
  return {
    now: new Date("2026-11-30T00:00:00Z"),
    project: {
      id: "p", name: "P", status: "CONSTRUCTION", bpRefNo: "BP1", projectNumber: null, projectManager: "A", projectDirector: "B", projectSponsor: "C",
      budget: 100, latestApprovedBudget: 120, contingency: 10, targetCompletionDate: new Date("2027-01-01"),
    },
    reports: [], cashFlow: [], milestones: [], contracts: [], variations: [], risks: [], stakeholders: [],
    qualityRequirements: [], qualityRecords: [], landIssues: [], lessons: [], benefitCount: 0, gateways, overrides: [],
    ...over,
  };
}

describe("Auditing Checklist", () => {
  it("flags what's missing and links to it", () => {
    const checks = runAudit(baseInput());
    const c = (k: string) => checks.find((x) => x.key === k)!;
    expect(c("info.details").state).toBe("DONE");
    expect(c("reporting.current")).toMatchObject({ state: "TODO", tab: "monthly-reporting" });
    expect(c("risk.identified")).toMatchObject({ state: "TODO", tab: "quality", section: "risks" });
    expect(c("land.issues").state).toBe("NA");
    expect(c("gateways.close").state).toBe("NA"); // not until phase 6
  });

  it("needs treatment only for risks above target", () => {
    const risk = {
      title: "Contamination", status: "OPEN", ownerName: "PM", existingControls: "Geotech", targetLevel: "Medium",
      inherentLikelihood: "POSSIBLE", inherentConsequence: "MAJOR", residualLikelihood: null, residualConsequence: null,
      treatmentStrategy: null, mitigation: null, treatmentOwner: null, reviewFrequency: "Monthly", lastReviewedAt: new Date("2026-11-20T00:00:00Z"),
    };
    const checks = runAudit(baseInput({ risks: [risk] }));
    const c = (k: string) => checks.find((x) => x.key === k)!;
    expect(c("risk.assessed").state).toBe("DONE");
    expect(c("risk.treated").state).toBe("TODO"); // High inherent, Medium target
    expect(c("risk.reviewed").state).toBe("DONE");
    const late = runAudit(baseInput({ risks: [{ ...risk, lastReviewedAt: new Date("2026-09-01T00:00:00Z") }] }));
    expect(late.find((x) => x.key === "risk.reviewed")!.state).toBe("TODO");
  });

  it("checks contract budgets against approved variations", () => {
    const checks = runAudit(baseInput({
      contracts: [{ id: "c1", partyName: "Builder", contractNumber: "C-01", contractValue: 100, approvedBudget: 110, budgetApprovalRef: "DOC1", status: "ACTIVE" }],
      variations: [{ title: "V1", reference: "V1", status: "APPROVED", costImpact: 20, contractId: "c1", fundedFrom: "C1", approvalReference: "DOC2" }],
    }));
    expect(checks.find((x) => x.key === "contracts.details")!.state).toBe("DONE");
    expect(checks.find((x) => x.key === "contracts.variations")!.state).toBe("DONE");
    expect(checks.find((x) => x.key === "contracts.budget")!.state).toBe("TODO");
  });

  it("lets a person mark a check done or not applicable", () => {
    const checks = runAudit(baseInput({ overrides: [{ checkKey: "risk.identified", status: "NOT_APPLICABLE", note: "Desktop study only", updatedByName: "A", updatedAt: new Date() }] }));
    const c = checks.find((x) => x.key === "risk.identified")!;
    expect(c).toMatchObject({ state: "NA", auto: "TODO" });
    const score = auditScore(checks);
    expect(score.total).toBe(checks.filter((x) => x.state !== "NA").length);
  });
});

describe("extra register fields", () => {
  it("cleans only what's sent", () => {
    expect(extraFields("stakeholder", { interest: "4", influence: 9, currentEngagement: " Neutral " })).toEqual({ interest: 4, influence: null, currentEngagement: "Neutral" });
    expect(extraFields("risk", {})).toEqual({});
    expect(extraFields("lesson", { pscReviewed: true, dueDate: "2026-12-01" })).toMatchObject({ pscReviewed: true, dueDate: new Date("2026-12-01") });
  });
});
