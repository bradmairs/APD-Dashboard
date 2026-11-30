import { ENDORSED, effectiveCategory, sizeProject, GATEWAYS, Category, Pathway } from "./meta";
import { TRACKER_DOCS, docRequirement, gatewayRequired, currentPhase, Requirement } from "./documents";

// Everything the Gateway Checklists work out from a project's records:
// its category, each gateway's state and the document tracker with the
// rows the dashboard can fill in by itself.

export interface SizingLike {
  pathway: string;
  ratings: unknown;
  adjustedCategory: string | null;
}
export interface AssessmentLike {
  gateway: number;
  pscDecision: string | null;
  recommendation: string | null;
  assessmentDate: Date | null;
  preparedBy: string | null;
  answers: unknown;
}
export interface DocumentLike {
  docKey: string;
  status: string;
  link: string | null;
  reviewedBy: string | null;
  reviewDate: Date | null;
  notes: string | null;
  updatedByName: string | null;
  updatedAt: Date;
}

export type GatewayState = "NOT_STARTED" | "IN_PROGRESS" | "RECOMMENDED" | "ENDORSED" | "NOT_ENDORSED";

export function gatewayState(a: AssessmentLike | undefined): GatewayState {
  if (!a) return "NOT_STARTED";
  if (a.pscDecision && ENDORSED.has(a.pscDecision)) return "ENDORSED";
  if (a.pscDecision === "NOT_ENDORSED") return "NOT_ENDORSED";
  if (a.recommendation) return "RECOMMENDED";
  return "IN_PROGRESS";
}

export interface GatewaySummary {
  pathway: Pathway;
  score: number | null;
  rated: number;
  calculatedCategory: Category | null;
  category: Category | null;
  sizingComplete: boolean;
  phase: number;
  gateways: { gateway: number; state: GatewayState; requirement: Requirement; phase: string }[];
  documents: TrackerRow[];
  docsRequired: number;
  docsComplete: number;
  docsDueRequired: number; // required docs in phases already passed or current
  docsDueComplete: number;
}

export interface TrackerRow {
  key: string;
  phase: number;
  label: string;
  requirement: Requirement;
  status: string; // effective status
  auto: boolean; // completed from the dashboard's own records
  autoNote?: string;
  link: string | null;
  reviewedBy: string | null;
  reviewDate: Date | null;
  notes: string | null;
  updatedByName: string | null;
}

export function summariseGateways(input: {
  status: string;
  sizing: SizingLike | null;
  assessments: AssessmentLike[];
  documents: DocumentLike[];
  benefitCount: number;
  lessonCount: number;
}): GatewaySummary {
  const pathway = (["STANDARD", "DTF", "EMERGENT"].includes(input.sizing?.pathway ?? "")
    ? input.sizing!.pathway
    : "STANDARD") as Pathway;
  const ratings = (input.sizing?.ratings ?? {}) as Record<string, unknown>;
  const sized = sizeProject(ratings);
  const category = effectiveCategory(sized.calculated, input.sizing?.adjustedCategory);
  const byGateway = new Map(input.assessments.map((a) => [a.gateway, a]));
  const states = GATEWAYS.map((g) => ({
    gateway: g.gateway,
    phase: g.phase,
    state: gatewayState(byGateway.get(g.gateway)),
    requirement: gatewayRequired(g.gateway, pathway, category),
  }));
  const highestEndorsed = Math.max(0, ...states.filter((s) => s.state === "ENDORSED").map((s) => s.gateway));
  const phase = currentPhase(input.status, highestEndorsed);

  const saved = new Map(input.documents.map((d) => [d.docKey, d]));
  const documents: TrackerRow[] = TRACKER_DOCS.map((doc) => {
    const row = saved.get(doc.key);
    let auto = false;
    let autoNote: string | undefined;
    if (doc.auto === "sizing" && sized.calculated) {
      auto = true;
      autoNote = "Sizing tool completed in the dashboard";
    } else if (doc.auto?.startsWith("gateway")) {
      const n = Number(doc.auto.slice(7));
      if (states[n - 1]?.state === "ENDORSED") {
        auto = true;
        autoNote = `Gateway ${n} endorsed in the dashboard`;
      }
    } else if (doc.auto === "benefits" && input.benefitCount > 0) {
      auto = true;
      autoNote = `${input.benefitCount} benefit${input.benefitCount === 1 ? "" : "s"} in the Benefits Realisation register`;
    } else if (doc.auto === "lessons" && input.lessonCount > 0) {
      auto = true;
      autoNote = `${input.lessonCount} lesson${input.lessonCount === 1 ? "" : "s"} in the Lessons Learnt register`;
    }
    return {
      key: doc.key,
      phase: doc.phase,
      label: doc.label,
      requirement: docRequirement(doc, pathway, category),
      status: auto ? "COMPLETE" : row?.status ?? "NOT_STARTED",
      auto,
      autoNote,
      link: row?.link ?? null,
      reviewedBy: row?.reviewedBy ?? null,
      reviewDate: row?.reviewDate ?? null,
      notes: row?.notes ?? null,
      updatedByName: row?.updatedByName ?? null,
    };
  });
  const counted = documents.filter((d) => d.requirement === "required" && d.status !== "NOT_APPLICABLE");
  const due = counted.filter((d) => d.phase <= phase);
  return {
    pathway,
    score: sized.rated ? sized.score : null,
    rated: sized.rated,
    calculatedCategory: sized.calculated,
    category,
    sizingComplete: pathway !== "STANDARD" || !!sized.calculated,
    phase,
    gateways: states,
    documents,
    docsRequired: counted.length,
    docsComplete: counted.filter((d) => d.status === "COMPLETE").length,
    docsDueRequired: due.length,
    docsDueComplete: due.filter((d) => d.status === "COMPLETE").length,
  };
}
