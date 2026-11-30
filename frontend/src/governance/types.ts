// Types for the Gateway Checklists and Auditing Checklist (3.2). The
// definitions (factors, questions, documents) come from the backend's
// /api/governance/meta so the wording lives in one place.

export type Option = { value: string; label: string };

export interface SizingFactor {
  key: string;
  theme: string;
  label: string;
  low: string;
  moderate: string;
  high: string;
}

export interface GatewayDef {
  gateway: number;
  phase: string;
  title: string;
  questions: { key: string; text: string }[];
  roles: { key: string; label: string }[];
}

export interface GovernanceMeta {
  sizingFactors: SizingFactor[];
  gateways: GatewayDef[];
  handoverQuestions: { key: string; text: string }[];
  options: Record<"handover" | "confidence" | "endorse" | "recommendation" | "decision" | "docStatus" | "benefitStatus" | "qualityStatus" | "landStatus" | "pathway", Option[]> & {
    requirementType: string[];
  };
  phases: string[];
  auditGroups: { key: string; label: string }[];
}

export type Category = "MINOR" | "MODERATE" | "MAJOR";
export type Requirement = "required" | "recommended" | "optional" | "not-needed" | "unknown";
export type GatewayState = "NOT_STARTED" | "IN_PROGRESS" | "RECOMMENDED" | "ENDORSED" | "NOT_ENDORSED";

export interface ProjectSizing {
  pathway: string;
  businessArea: string | null;
  proposalAuthor: string | null;
  dateAssessed: string | null;
  assessmentStage: string | null;
  ratings: Record<string, string>;
  comments: Record<string, string>;
  score: number | null;
  calculatedCategory: Category | null;
  adjustedCategory: string | null;
  adjustmentReason: string | null;
  adjustmentApprovedBy: string | null;
  adjustmentDate: string | null;
  updatedByName: string | null;
  updatedAt: string;
}

export interface GatewayAssessment {
  gateway: number;
  handover: string | null;
  assessmentDate: string | null;
  preparedBy: string | null;
  answers: Record<string, { confidence?: string; comments?: string }>;
  endorsements: Record<string, { name?: string; decision?: string; comments?: string; date?: string }>;
  handoverAnswers: Record<string, { answer?: string; comments?: string }>;
  receivingLead: string | null;
  handoverAcceptedDate: string | null;
  recommendation: string | null;
  conditions: string | null;
  pscChair: string | null;
  pscDecision: string | null;
  pscDate: string | null;
  delegateName: string | null;
  delegateDecision: string | null;
  delegateDate: string | null;
  updatedByName: string | null;
  updatedAt: string;
}

export interface TrackerRow {
  key: string;
  phase: number;
  label: string;
  requirement: Requirement;
  status: string;
  auto: boolean;
  autoNote?: string;
  link: string | null;
  reviewedBy: string | null;
  reviewDate: string | null;
  notes: string | null;
  updatedByName: string | null;
}

export interface GatewaySummary {
  pathway: "STANDARD" | "DTF" | "EMERGENT";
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
  docsDueRequired: number;
  docsDueComplete: number;
}

export type CheckState = "DONE" | "TODO" | "NA";
export interface AuditCheck {
  key: string;
  group: string;
  label: string;
  state: CheckState;
  auto: CheckState;
  detail: string;
  tab: string;
  section?: string;
  fromPhase?: number;
  override?: { status: string; note: string | null; by: string; at: string };
}

export interface Benefit {
  id: string;
  reference: string | null;
  originalProblem: string | null;
  description: string;
  metrics: string | null;
  timeframe: string | null;
  ownerName: string | null;
  status: string;
  comments: string | null;
}
export interface QualityRequirement {
  id: string;
  reference: string | null;
  deliverable: string;
  requirementType: string | null;
  consequence: string | null;
  acceptanceCriteria: string | null;
  evidenceRequired: string | null;
  status: string;
  ownerName: string | null;
  reviewer: string | null;
  comments: string | null;
}
export interface LandIssue {
  id: string;
  landowner: string;
  propertyAddress: string | null;
  description: string;
  status: string;
  dateIdentified: string | null;
  targetResolutionDate: string | null;
  comments: string | null;
}

export interface ProjectGovernance {
  projectId: string;
  sizing: ProjectSizing | null;
  assessments: GatewayAssessment[];
  summary: GatewaySummary;
  audit: { checks: AuditCheck[]; score: { done: number; total: number; percent: number } };
  benefits: Benefit[];
  qualityRequirements: QualityRequirement[];
  landIssues: LandIssue[];
}

export interface PortfolioRow {
  id: string;
  name: string;
  projectNumber: string | null;
  bpRefNo: string | null;
  projectManager: string | null;
  status: string;
  gateways: Omit<GatewaySummary, "documents">;
  audit: {
    done: number;
    total: number;
    percent: number;
    todo: { key: string; group: string; label: string }[];
    groups: Record<string, { done: number; total: number }>;
  };
}
