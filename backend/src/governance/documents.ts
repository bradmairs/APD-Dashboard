import { Category, Pathway } from "./meta";

// The Phase Document Tracker: every document the gateway process asks
// for, the phase it belongs to and which project categories need it.
export type Need = "MINOR" | "MODERATE" | "MAJOR" | "DTF";

export interface TrackerDoc {
  key: string;
  phase: number; // 1 Initiate .. 6 Close
  label: string;
  requiredFor: Need[] | "ALL" | "AS_REQUIRED";
  recommendedFor?: Need[];
  // Filled in by the dashboard itself (see autoComplete below).
  auto?: "sizing" | `gateway${1 | 2 | 3 | 4 | 5}` | "benefits" | "lessons";
}

export const PHASES = ["Initiate", "Prove", "Plan", "Procure", "Implement", "Close"];

export const TRACKER_DOCS: TrackerDoc[] = [
  { key: "bcc", phase: 1, label: "Business Case Concept (BCC)", requiredFor: "ALL" },
  { key: "sizing", phase: 1, label: "Project Sizing Tool output", requiredFor: ["MINOR", "MODERATE", "MAJOR"], auto: "sizing" },
  { key: "gateway1", phase: 1, label: "Gateway 1 Maturity Assessment & Endorsement", requiredFor: "ALL", auto: "gateway1" },
  { key: "pbc", phase: 2, label: "Preliminary Business Case (indicative cost, schedule, procurement strategy, stakeholder strategy)", requiredFor: ["MODERATE", "MAJOR", "DTF"] },
  { key: "npv", phase: 2, label: "NPV / NPC / Triple Bottom Line analysis (where options have materially different lifecycle costs)", requiredFor: ["MAJOR", "DTF"], recommendedFor: ["MODERATE"] },
  { key: "gateway2", phase: 2, label: "Gateway 2 Maturity Assessment & Endorsement", requiredFor: ["MODERATE", "MAJOR", "DTF"], auto: "gateway2" },
  { key: "dbc", phase: 3, label: "Detailed Business Case (updated costing, schedule, procurement plan, comms & stakeholder engagement plan, governance)", requiredFor: ["MODERATE", "MAJOR", "DTF"] },
  { key: "gateway3", phase: 3, label: "Gateway 3 Maturity Assessment & Endorsement", requiredFor: ["MODERATE", "MAJOR", "DTF"], auto: "gateway3" },
  { key: "tep", phase: 3, label: "Tender Evaluation Plan / EOI documentation (DTF only)", requiredFor: ["DTF"] },
  { key: "gateway3b", phase: 3, label: "Gateway 3B Maturity Assessment (Readiness for Market) (DTF only)", requiredFor: ["DTF"] },
  { key: "procurementPlan", phase: 4, label: "Procurement Plan / Tender Documents", requiredFor: "ALL" },
  { key: "bcVariation", phase: 4, label: "Business Case Variation (if required)", requiredFor: "AS_REQUIRED" },
  { key: "gateway4", phase: 4, label: "Gateway 4 Maturity Assessment & Endorsement", requiredFor: "ALL", auto: "gateway4" },
  { key: "workpaper", phase: 5, label: "Project Management Workpaper (Monthly Report, Variation Register, Risk & Issue Register, Contract Administration records)", requiredFor: "ALL" },
  { key: "handoverSummary", phase: 5, label: "Handover Meeting Summary", requiredFor: "ALL" },
  { key: "completionAdvice", phase: 5, label: "Project Completion Advice", requiredFor: "ALL" },
  { key: "handoverCertificate", phase: 5, label: "Project Deliverable Handover Certificate", requiredFor: "ALL" },
  { key: "gateway5", phase: 5, label: "Gateway 5 Maturity Assessment & Endorsement", requiredFor: "ALL", auto: "gateway5" },
  { key: "benefits", phase: 6, label: "Benefits Realisation Register entry", requiredFor: "ALL", auto: "benefits" },
  { key: "lessons", phase: 6, label: "Lessons Learnt Register entry", requiredFor: "ALL", auto: "lessons" },
  { key: "wip", phase: 6, label: "WIP / Asset Capitalisation Report", requiredFor: "ALL" },
  { key: "gateway6", phase: 6, label: "Gateway 6 Maturity Assessment (DTF Benefits Realisation Review) (DTF only)", requiredFor: ["DTF"] },
];

// "required" | "recommended" | "optional" | "not-needed" | "unknown"
// (unknown: the category depends on a sizing assessment not yet done).
export type Requirement = "required" | "recommended" | "optional" | "not-needed" | "unknown";

export function docRequirement(doc: TrackerDoc, pathway: Pathway, category: Category | null): Requirement {
  if (doc.requiredFor === "AS_REQUIRED") return "optional";
  if (doc.requiredFor === "ALL") return doc.key === "sizing" && pathway !== "STANDARD" ? "not-needed" : "required";
  const need: Need | null = pathway === "DTF" ? "DTF" : pathway === "EMERGENT" ? null : category;
  if (pathway === "EMERGENT") return "not-needed";
  if (!need) return "unknown";
  if (doc.requiredFor.includes(need)) return "required";
  if (doc.recommendedFor?.includes(need)) return "recommended";
  return "not-needed";
}

export function gatewayRequired(gateway: number, pathway: Pathway, category: Category | null): Requirement {
  const doc = TRACKER_DOCS.find((d) => d.key === `gateway${gateway}`)!;
  if (pathway === "EMERGENT") return "not-needed";
  return docRequirement(doc, pathway, category);
}

// The project's phase (1 Initiate .. 6 Close) from its status, moved on
// by any gateway already endorsed (an endorsed Gateway 2 means Plan).
const STATUS_PHASE: Record<string, number> = {
  PLANNING: 1,
  DESIGN: 3,
  TENDER: 4,
  CONSTRUCTION: 5,
  PROJECT_COMPLETION: 5,
  DEFECTS_LIABILITY: 6,
  COMPLETE: 6,
};

export function currentPhase(status: string, highestEndorsedGateway: number): number {
  const fromStatus = STATUS_PHASE[status] ?? 1;
  return Math.min(6, Math.max(fromStatus, highestEndorsedGateway + 1));
}
