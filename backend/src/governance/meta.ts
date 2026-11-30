// What GVW's "Project Sizing Tool and Gateway Checklists" workbook asks
// for, as data. The frontend reads it from GET /api/governance/meta, so
// the wording lives in one place. Wording is kept as in the workbook.

export type Rating = "LOW" | "MODERATE" | "HIGH";
export type Category = "MINOR" | "MODERATE" | "MAJOR";
export type Pathway = "STANDARD" | "DTF" | "EMERGENT";

export interface SizingFactor {
  key: string;
  theme: "Cost" | "Complexity" | "Time" | "Stakeholders" | "Risk";
  label: string;
  low: string;
  moderate: string;
  high: string;
}

export const SIZING_FACTORS: SizingFactor[] = [
  { key: "budget", theme: "Cost", label: "Budget", low: "Less than $50,000.", moderate: "$50,000 to $500,000.", high: "More than $500,000." },
  {
    key: "scope", theme: "Complexity", label: "Scope",
    low: "Easily understood scope and problem; the solution and required products are clearly defined and easily achievable.",
    moderate: "The scope, and eventual solution, have been defined; scope involves multiple stages or products to be produced.",
    high: "Initial project scope has been defined and is identified as complex. The problem and/or solution may be difficult to understand. Final products may not be defined.",
  },
  {
    key: "quality", theme: "Complexity", label: "Quality",
    low: "Final products have large tolerances.",
    moderate: "Final product specifications have some permissible tolerance.",
    high: "Final products must meet detailed specifications; minimal quality tolerance acceptable.",
  },
  {
    key: "changeImpact", theme: "Complexity", label: "Change Impact",
    low: "Few teams impacted by project solution; minimal impact on service delivery or operating procedures.",
    moderate: "Multiple teams impacted by project solution; changes will impact service delivery and operating procedures.",
    high: "Solution impacts entire organisation; changes significantly impact GVW's service delivery and operating procedures.",
  },
  {
    key: "understanding", theme: "Complexity", label: "Understanding",
    low: "Project expectations are clearly understood by all parties involved.",
    moderate: "Project features detailed elements that are understood by subject matter experts. There is clarity regarding the work being undertaken.",
    high: "The expected deliverables are complex and there may not be a common understanding of the work to be undertaken. The business driver, problem, and/or solution require further clarity.",
  },
  {
    key: "deadlines", theme: "Time", label: "Deadlines",
    low: "Schedule has large time tolerance and is negotiable; no specific timelines or externally imposed date imperative.",
    moderate: "Schedule has set tolerances and can undergo minor variations; however, deadlines are firm.",
    high: "Deadline is fixed and cannot be changed; schedule has no room for flexibility.",
  },
  {
    key: "dependencies", theme: "Time", label: "Dependencies",
    low: "No major dependencies or inter-related projects.",
    moderate: "Some major dependencies or inter-related projects but considered low risk.",
    high: "Major high-risk dependencies or inter-related projects.",
  },
  { key: "teamSize", theme: "Stakeholders", label: "Size of Project Team", low: "1 or 2", moderate: "3 to 5", high: "More than 5" },
  {
    key: "stakeholders", theme: "Stakeholders", label: "Stakeholders",
    low: "Few stakeholders/stakeholder groups need to be engaged, consulted and informed throughout the project; no external stakeholders.",
    moderate: "Multiple stakeholders/stakeholder groups need to be engaged, consulted and informed throughout the project; external stakeholders (customers, government organisations, etc.) may exist.",
    high: "High levels of internal and external stakeholder engagement required; multiple lines of communication.",
  },
  {
    key: "domainExperience", theme: "Stakeholders", label: "Domain Experience",
    low: "Project team has experience in the domain, undertaking similar projects previously.",
    moderate: "Project team has some experience in the domain, undertaking similar projects previously.",
    high: "Project team has no previous experience in the domain.",
  },
  {
    key: "safety", theme: "Risk", label: "Safety",
    low: "Without appropriate controls and procedures in place: incident resulting in minor first aid injuries. No Lost Time Injury (LTI) recorded.",
    moderate: "Without appropriate controls and procedures in place: incident resulting in medical treatment and recoverable injuries. LTI recorded and possible short-term hospitalisation required.",
    high: "Without appropriate controls and procedures in place: incident resulting in multiple casualties, or a single fatality, not caused by GVW negligence. LTI recorded and long-term hospitalisation/recovery required, or fatality or permanent serious injury.",
  },
  {
    key: "environment", theme: "Risk", label: "Environment / Cultural Heritage",
    low: "Without appropriate controls and procedures in place, impacts to the environment occur that: are non-compliant with permit/approval where no species or cultural heritage has been damaged; are within the immediate area of the source of impact; cause no human illness requiring medical treatment; have no detectable effect on waterways; do not require third-party involvement.",
    moderate: "Without appropriate controls and procedures in place, impacts to the environment occur that: are non-compliant with permit/approval where indigenous species or cultural heritage have been damaged (potential offset cost up to $20,000); may extend beyond the immediate local area; cause one person to require medical treatment; have detectable impact on waterways 0–10km downstream; require notification of a third party (e.g. EPA, DEECA, Traditional Owner Corporation).",
    high: "Without appropriate controls and procedures in place, impacts to the environment occur that: are non-compliant with permit/approval with potential offset cost exceeding $100,000; extend regionally; cause human fatality or health effects requiring multiple hospitalisations; have significant impact on waterways/town water supplies 10–100km downstream requiring remediation; require formal third-party (e.g. EPA, DEECA, Traditional Owner Corporation) involvement.",
  },
  {
    key: "reputation", theme: "Risk", label: "Reputation",
    low: "Without appropriate controls and procedures in place: internal dissent or isolated external criticism against GVW. No external impact to reputation.",
    moderate: "Without appropriate controls and procedures in place: criticism from stakeholders involving local community reaction, resulting in negative local press coverage.",
    high: "Without appropriate controls and procedures in place: substantial active criticism from key stakeholders, resulting in state or national media coverage.",
  },
];

// Weighted scores: Low 0.07 for any factor; Moderate 0.4 (0.8 for the
// three Risk factors); High 1.3 (3.25 for the Risk factors).
export function factorScore(factor: SizingFactor, rating: Rating | undefined): number {
  if (rating === "LOW") return 0.07;
  if (rating === "MODERATE") return factor.theme === "Risk" ? 0.8 : 0.4;
  if (rating === "HIGH") return factor.theme === "Risk" ? 3.25 : 1.3;
  return 0;
}

export interface SizingResult {
  rated: number;
  score: number;
  calculated: Category | null; // null until all 13 are rated
}

export function sizeProject(ratings: Record<string, unknown>): SizingResult {
  let rated = 0;
  let score = 0;
  for (const f of SIZING_FACTORS) {
    const r = ratings[f.key];
    if (r === "LOW" || r === "MODERATE" || r === "HIGH") {
      rated++;
      score += factorScore(f, r);
    }
  }
  score = Math.round(score * 100) / 100;
  const calculated: Category | null =
    rated < SIZING_FACTORS.length ? null : score >= 7 ? "MAJOR" : score >= 2 ? "MODERATE" : "MINOR";
  return { rated, score, calculated };
}

const CATEGORY_RANK: Record<Category, number> = { MINOR: 0, MODERATE: 1, MAJOR: 2 };

// The category that applies: the calculated one, unless the Sponsor or
// Steering Committee escalated it (never de-escalated).
export function effectiveCategory(calculated: Category | null, adjusted: string | null | undefined): Category | null {
  if (!calculated) return null;
  if (adjusted === "MODERATE" || adjusted === "MAJOR") {
    return CATEGORY_RANK[adjusted] > CATEGORY_RANK[calculated] ? adjusted : calculated;
  }
  return calculated;
}

// ---- Gateway Maturity Assessment & Endorsement ----------------------

export interface GatewayDef {
  gateway: number;
  phase: string; // the phase this gateway closes
  title: string;
  questions: { key: string; text: string }[];
  roles: { key: string; label: string }[];
  // Which categories need this gateway (from the Phase Document Tracker).
  requiredFor: ("MINOR" | "MODERATE" | "MAJOR" | "DTF")[];
}

const STANDARD_QUESTIONS = [
  { key: "scope", text: "Is the scope suitably defined based on expected project maturity? (Is it clearly defined, stable, and agreed by all key stakeholders?)" },
  { key: "costing", text: "Is the costing as accurate as possible for this stage? (Reflects real market/delivery conditions)" },
  { key: "dates", text: "Are the target dates for remaining gateway approvals accurate and defined?" },
  { key: "governance", text: "Is governance clear? Have you proposed roles and have they been agreed by each party? (Roles, accountabilities, and next decision points are unambiguous)" },
  { key: "risks", text: "Are risks and issues current and owned? (Register reviewed and updated this stage)" },
  { key: "documents", text: "Is the Document Tracker for this phase complete?" },
];

const STANDARD_ROLES = [
  { key: "pm", label: "Project Manager" },
  { key: "sponsor", label: "Project Sponsor (Asset Owner)" },
  { key: "seniorUser", label: "Senior User (team who will operate/use the outcome)" },
  { key: "supplierPlan", label: "Senior Supplier (team who will plan/design)" },
  { key: "supplierDeliver", label: "Senior Supplier (team who will deliver)" },
  { key: "procurement", label: "Procurement Representative (if relevant)" },
  { key: "risk", label: "Risk Representative (if relevant)" },
];

export const GATEWAYS: GatewayDef[] = [
  { gateway: 1, phase: "Initiate", title: "Gateway 1", questions: STANDARD_QUESTIONS, roles: STANDARD_ROLES, requiredFor: ["MINOR", "MODERATE", "MAJOR", "DTF"] },
  { gateway: 2, phase: "Prove", title: "Gateway 2", questions: STANDARD_QUESTIONS, roles: STANDARD_ROLES, requiredFor: ["MODERATE", "MAJOR", "DTF"] },
  { gateway: 3, phase: "Plan", title: "Gateway 3", questions: STANDARD_QUESTIONS, roles: STANDARD_ROLES, requiredFor: ["MODERATE", "MAJOR", "DTF"] },
  { gateway: 4, phase: "Procure", title: "Gateway 4", questions: STANDARD_QUESTIONS, roles: STANDARD_ROLES, requiredFor: ["MINOR", "MODERATE", "MAJOR", "DTF"] },
  {
    gateway: 5, phase: "Implement", title: "Gateway 5",
    questions: [
      { key: "delivered", text: "Has everything that was promised been delivered?" },
      { key: "closeout", text: "Has risk, variation, benefits and issues documentation been completed?" },
      { key: "documents", text: "Is the Document Tracker for this phase complete?" },
    ],
    roles: [
      { key: "sponsor", label: "Project Sponsor (Asset Owner)" },
      { key: "seniorUser", label: "Senior User (team who will operate/use the outcome)" },
      { key: "supplierPlan", label: "Senior Supplier (team who did plan/design)" },
      { key: "supplierDeliver", label: "Senior Supplier (team who delivered)" },
      { key: "procurement", label: "Procurement Representative (if relevant)" },
      { key: "risk", label: "Risk Representative (if relevant)" },
    ],
    requiredFor: ["MINOR", "MODERATE", "MAJOR", "DTF"],
  },
];

export const HANDOVER_QUESTIONS = [
  { key: "tracker", text: "Have you reviewed the full Document Tracker for all prior phases and confirmed nothing required is missing?" },
  { key: "assumptions", text: "Do you understand the assumptions, exclusions, and constraints behind the current scope and cost?" },
  { key: "risks", text: "Are you aware of all open risks and issues, and do you agree with the current risk owner assignments?" },
  { key: "deliver", text: "Are you satisfied you can deliver / operate this project's outcome as currently scoped?" },
];

export const OPTIONS = {
  handover: [
    { value: "NO", label: "No" },
    { value: "APD", label: "Yes - Planning to Delivery (APD)" },
    { value: "OPERATIONS", label: "Yes - Delivery to Operations" },
  ],
  confidence: [
    { value: "HIGH", label: "High" },
    { value: "MEDIUM", label: "Medium" },
    { value: "LOW", label: "Low" },
  ],
  endorse: [
    { value: "YES", label: "Yes" },
    { value: "YES_WITH_CONDITIONS", label: "Yes - with conditions" },
    { value: "NO", label: "No" },
  ],
  recommendation: [
    { value: "PROCEED", label: "Recommend progression to gateway" },
    { value: "PROCEED_WITH_CONDITIONS", label: "Recommend progression with conditions" },
    { value: "NOT_READY", label: "Not yet ready - further work required" },
  ],
  decision: [
    { value: "ENDORSED", label: "Endorsed" },
    { value: "ENDORSED_WITH_CONDITIONS", label: "Endorsed with conditions" },
    { value: "NOT_ENDORSED", label: "Not endorsed - rework required" },
  ],
  docStatus: [
    { value: "NOT_STARTED", label: "Not started" },
    { value: "IN_PROGRESS", label: "In progress" },
    { value: "COMPLETE", label: "Complete" },
    { value: "NOT_APPLICABLE", label: "N/A for this project" },
  ],
  benefitStatus: [
    { value: "ON_TRACK", label: "On Track" },
    { value: "AT_RISK", label: "At Risk" },
    { value: "REALISED", label: "Realised" },
    { value: "NOT_REALISED", label: "Not Realised" },
    { value: "TOO_EARLY", label: "Too Early to Assess" },
  ],
  qualityStatus: [
    { value: "NOT_STARTED", label: "Not Started" },
    { value: "IN_PROGRESS", label: "In Progress" },
    { value: "UNDER_REVIEW", label: "Under Review" },
    { value: "ACCEPTED", label: "Accepted" },
    { value: "REJECTED", label: "Rejected" },
    { value: "CLOSED", label: "Closed" },
  ],
  landStatus: [
    { value: "OPEN", label: "Open" },
    { value: "IN_PROGRESS", label: "In progress" },
    { value: "RESOLVED", label: "Resolved" },
  ],
  pathway: [
    { value: "STANDARD", label: "Standard capital project (use the sizing tool)" },
    { value: "DTF", label: "DTF-referred (follows DTF's own templates)" },
    { value: "EMERGENT", label: "Emergent / urgent works (own pathway)" },
  ],
  // Project Workbook v7 risk register lists.
  treatmentStrategy: ["Avoid", "Mitigate", "Share", "Retention", "Exploit", "Enhance"],
  reviewFrequency: ["Weekly", "Fortnightly", "Monthly", "Quarterly"],
  reportingRequired: [
    "Project Sponsor and Portfolio Steering Committee",
    "Project Sponsor and Portfolio Steering Committee (by exception)",
    "Project Sponsor",
    "Register maintenance only",
    "Other (specify in comments)",
  ],
  movement: ["New", "No Movement", "Increased", "Decreased"],
  engagement: ["Unaware", "Resistant", "Neutral", "Supportive", "Leading"],
  requirementType: ["GVW Internal Standard", "Australian Standard", "WSAA Code", "Contract Specification", "Regulatory / Permit", "Other"],
};

// The workbook's "Mark X" endorsement decisions that count as endorsed.
export const ENDORSED = new Set(["ENDORSED", "ENDORSED_WITH_CONDITIONS"]);
