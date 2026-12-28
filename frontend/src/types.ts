import type { MonthlyReportContent } from "./monthlyReport/model";
export type Role = "ADMIN" | "MEMBER" | "VIEWER";

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  active: boolean;
  createdAt: string;
  // Only populated on the logged-in user's own record (login/me responses) —
  // see PUT /api/auth/preferences. Not selected on the admin Users list.
  emailDigestOptIn?: boolean;
  // Own record only — the saved Today & Upcoming project manager filter.
  upcomingManagerFilter?: string | null;
  // Own record only — the main dashboard's last view (see DashboardPage).
  dashboardView?: Record<string, unknown> | null;
  // Own record (login/me) and the admin Users list — see backend/src/twoFactor.ts.
  twoFactorEnabled?: boolean;
  // Own record only (3.0): read/snoozed notifications, and the visit before
  // this one ("what changed since your last visit").
  notificationState?: Record<string, string> | null;
  previousSeenAt?: string | null;
}

export type ProjectStatus =
  | "PLANNING"
  | "DESIGN"
  | "TENDER"
  | "CONSTRUCTION"
  | "PROJECT_COMPLETION"
  | "DEFECTS_LIABILITY"
  | "COMPLETE"
  | "ON_HOLD"
  | "CANCELLED";

export type TaskStatus = "TODO" | "IN_PROGRESS" | "DONE";
export type TaskRecurrence = "NONE" | "DAILY" | "WEEKLY" | "MONTHLY";

export interface Task {
  id: string;
  // Null for a portfolio-wide task — relevant to every project rather than
  // scoped to one (e.g. "Complete monthly reports").
  projectId: string | null;
  title: string;
  description: string | null;
  status: TaskStatus;
  dueDate: string | null;
  recurrence: TaskRecurrence;
  meetingMinutesId: string | null;
  createdAt: string;
  updatedAt: string;
  project?: { id: string; name: string };
}

export interface TaskTemplateItem {
  id: string;
  templateId: string;
  title: string;
  description: string | null;
  dueOffsetDays: number | null;
  sortOrder: number;
}

export interface TaskTemplate {
  id: string;
  name: string;
  description: string | null;
  // 3.0: the asset type it sets new projects up for, and milestones it adds.
  assetType?: string | null;
  milestones?: string[];
  checklist?: TemplateChecklistItem[];
  createdById: string | null;
  createdAt: string;
  updatedAt: string;
  items: TaskTemplateItem[];
}

export interface TaskTemplateItemInput {
  title: string;
  description?: string | null;
  dueOffsetDays?: number | null;
}

export interface TaskTemplateInput {
  name: string;
  description?: string | null;
  items: TaskTemplateItemInput[];
  assetType?: string | null;
  milestones?: string[];
  checklist?: TemplateChecklistItem[];
}

export interface TemplateChecklistItem {
  phase: ChecklistPhase;
  title: string;
}

// What a new project starts from.
export interface ProjectStart {
  templateId?: string;
  copyFrom?: { projectId: string; parts: CopyPart[] };
}

export type CopyPart = "milestones" | "tasks" | "checklists";

export type TaskInput = Omit<
  Task,
  "id" | "projectId" | "createdAt" | "updatedAt" | "project"
>;

export interface Project {
  id: string;
  name: string;
  description: string | null;
  assetType: string | null;
  status: ProjectStatus;
  projectNumber: string | null;
  bpRefNo: string | null;
  // Display name; derived server-side from projectManagerId when that's set.
  projectManager: string | null;
  // The linked user account — notifications go to this user.
  projectManagerId: string | null;
  projectDirector: string | null;
  projectSponsor: string | null;
  location: string | null;
  contractor: string | null;
  consultant: string | null;
  trimFolder: string | null;
  budget: string | null;
  latestApprovedBudget: string | null;
  contractValue: string | null;
  // 3.0: contingency held within the budget (optional), for cost forecasting.
  contingency?: string | null;
  startDate: string | null;
  targetCompletionDate: string | null;
  actualCompletionDate: string | null;
  // Months of defects liability after actual completion; null = 12.
  defectsLiabilityMonths?: number | null;
  createdById: string | null;
  createdBy: { id: string; name: string } | null;
  createdAt: string;
  updatedAt: string;
  tasks?: Task[];
  // Demo data (Admin settings): removed when demo data is turned off.
  isDemo?: boolean;
}

export type ProjectInput = Omit<
  Project,
  "id" | "createdById" | "createdBy" | "createdAt" | "updatedAt" | "tasks"
>;

export interface ActivityLogEntry {
  id: string;
  projectId: string | null;
  projectName: string;
  userId: string | null;
  userName: string;
  action: string;
  createdAt: string;
}

export interface Attachment {
  id: string;
  projectId: string;
  originalName: string;
  mimeType: string;
  size: number;
  meetingMinutesId: string | null;
  defectId: string | null;
  rfiId?: string | null;
  taskId?: string | null;
  uploadedById: string | null;
  uploadedByName: string;
  createdAt: string;
}

export type RagStatus = "GREEN" | "AMBER" | "RED";

export interface MonthlyReport {
  id: string;
  projectId: string;
  reportingMonth: string;
  projectPhase: string;
  currentStatus: string;
  recentlyCompleted: string | null;
  monthlyLookahead: string | null;
  budgetHealth: RagStatus;
  budgetComments: string | null;
  scheduleHealth: RagStatus;
  scheduleComments: string | null;
  // The full workbook layout (see monthlyReport/model.ts); the server fills
  // it in from the columns above for reports saved before it existed.
  content: MonthlyReportContent;
  loggedAt: string | null;
  syncedAt: string | null;
  createdById: string | null;
  authorName: string;
  createdAt: string;
  updatedAt: string;
}

export type MonthlyReportInput = Omit<
  MonthlyReport,
  "id" | "projectId" | "createdById" | "authorName" | "createdAt" | "updatedAt" | "loggedAt" | "syncedAt"
>;

export interface MonthlyReportDraft {
  reportingMonth: string;
  content: MonthlyReportContent;
  autoFields: string[];
}

export interface MonthlyReportWorkbook {
  source: "sharepoint" | "upload" | null;
  fileName: string | null;
  webUrl: string | null;
}

export interface WorkbookImportSummary {
  created: string[];
  updated: string[];
  skipped: string[];
  // 3.1: when "update the project from the workbook" was ticked.
  projectData?: {
    cashFlow: { created: number; updated: number; skipped: number };
    milestones: { created: number; updated: number; skipped: number };
    approvedCompletion: "set" | "kept" | "none";
  } | null;
}

export interface ProjectDataImportOptions {
  importProjectData: boolean;
  overwrite: boolean;
}

export interface WorkbookSyncResult {
  target: "sharepoint" | "upload";
  cellsChanged: number;
  logged: "appended" | "replaced" | null;
  report: MonthlyReport;
}

export interface SharePointStatus {
  configured: boolean;
  mode: "app" | "user" | null;
  connected: boolean;
  account: string | null;
  folderUrl: string | null;
}

export interface SharePointFile {
  driveId: string;
  itemId: string;
  name: string;
  webUrl: string;
  lastModified: string;
  folder: string | null;
  score: number;
}

export interface Milestone {
  id: string;
  projectId: string;
  wbsItem: string | null;
  taskActivity: string;
  percentComplete: number;
  startDate: string | null;
  originalCompletion: string | null;
  forecastedCompletion: string | null;
  actualCompletion: string | null;
  notes: string | null;
  programmeUid: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export type UpcomingMilestone = Pick<Milestone, "id" | "projectId" | "taskActivity" | "originalCompletion" | "forecastedCompletion">;

// A milestone read from a programme: with an id it updates that one.
export type MilestoneImportRow = { id?: string; programmeUid: string } & Partial<Omit<MilestoneInput, "notes">>;

export type MilestoneInput = Omit<
  Milestone,
  "id" | "projectId" | "programmeUid" | "sortOrder" | "createdAt" | "updatedAt"
>;

export type CashFlowType = "ACTUAL" | "FORECAST";

export interface CashFlowEntry {
  id: string;
  projectId: string;
  month: string;
  type: CashFlowType;
  amount: string;
  createdAt: string;
  updatedAt: string;
}

export type CashFlowEntryInput = Omit<
  CashFlowEntry,
  "id" | "projectId" | "createdAt" | "updatedAt"
>;

export interface SiteVisit {
  id: string;
  projectId: string;
  visitDate: string;
  location: string;
  // Labelled "Site Visit Purpose" in the UI.
  notes: string | null;
  // Labelled "Site Visit Notes" in the UI.
  discussionNotes: string | null;
  outcomesAndActions: string | null;
  visitedById: string | null;
  visitedByName: string;
  createdAt: string;
  updatedAt: string;
}

export type SiteVisitInput = Omit<
  SiteVisit,
  "id" | "projectId" | "visitedById" | "visitedByName" | "createdAt" | "updatedAt"
>;

export interface SiteVisitPhoto {
  id: string;
  siteVisitId: string;
  originalName: string;
  mimeType: string;
  size: number;
  latitude: number | null;
  longitude: number | null;
  takenAt: string | null;
  uploadedById: string | null;
  uploadedByName: string;
  createdAt: string;
  siteVisit?: { id: string; location: string; visitDate: string };
  archiveMediaId: string | null;
  archiveSyncedAt: string | null;
  archiveSyncError: string | null;
}

export type ArchiveItemType = "ASSET" | "MEDIA" | "FILE";

export interface ArchiveLink {
  id: string;
  projectId: string;
  archiveType: ArchiveItemType;
  archiveId: string;
  label: string;
  url: string;
  createdById: string | null;
  createdByName: string;
  createdAt: string;
}

// Shapes returned by the Engineering Archive's own /api/search, proxied
// through this backend at /api/archive-search — only the fields the search
// UI actually displays, not every column the Archive's database has.
export interface ArchiveSearchResult {
  query: string;
  assets: Array<{ id: string; name: string; description: string | null }>;
  media: Array<{ id: string; fileName: string; kind: "PHOTO" | "VIDEO"; locationName: string | null }>;
  files: Array<{ id: string; fileName: string; category: string | null }>;
}

export type VariationStatus = "PROPOSED" | "APPROVED" | "REJECTED";

export interface Variation {
  id: string;
  projectId: string;
  reference: string | null;
  title: string;
  description: string | null;
  category: string | null;
  costImpact: string;
  timeImpactDays: number | null;
  status: VariationStatus;
  dateRaised: string;
  dateDecided: string | null;
  raisedById: string | null;
  raisedByName: string;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  contractId?: string | null;
  fundedFrom?: string | null;
  approvalReference?: string | null;
}

export type VariationInput = Omit<
  Variation,
  | "id"
  | "projectId"
  | "dateDecided"
  | "raisedById"
  | "raisedByName"
  | "createdAt"
  | "updatedAt"
>;

export type RiskType = "RISK" | "OPPORTUNITY";

export type RiskLikelihood =
  | "RARE"
  | "UNLIKELY"
  | "POSSIBLE"
  | "LIKELY"
  | "ALMOST_CERTAIN";

export type RiskConsequence =
  | "INSIGNIFICANT"
  | "MINOR"
  | "MODERATE"
  | "MAJOR"
  | "SEVERE";

export type RiskStatus = "OPEN" | "MITIGATING" | "CLOSED";

export interface Risk {
  id: string;
  projectId: string;
  type: RiskType;
  title: string;
  description: string | null;
  category: string | null;
  inherentLikelihood: RiskLikelihood;
  inherentConsequence: RiskConsequence;
  residualLikelihood: RiskLikelihood | null;
  residualConsequence: RiskConsequence | null;
  mitigation: string | null;
  ownerName: string | null;
  dueDate: string | null;
  status: RiskStatus;
  createdById: string | null;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
  project?: { id: string; name: string };
  // Project Workbook v7 fields (3.2).
  impact?: string | null;
  existingControls?: string | null;
  targetLevel?: string | null;
  treatmentStrategy?: string | null;
  treatmentOwner?: string | null;
  reviewFrequency?: string | null;
  reportingRequired?: string | null;
  movement?: string | null;
  lastReviewedAt?: string | null;
}

export type RiskInput = Omit<
  Risk,
  "id" | "projectId" | "createdById" | "createdByName" | "createdAt" | "updatedAt" | "project"
>;

export type ActionType = "ACTION" | "DECISION";

export type ActionItemStatus = "OPEN" | "IN_PROGRESS" | "DONE";

export interface ActionItem {
  id: string;
  projectId: string;
  type: ActionType;
  title: string;
  description: string | null;
  category: string | null;
  ownerName: string | null;
  dueDate: string | null;
  status: ActionItemStatus;
  dateRaised: string;
  dateClosed: string | null;
  raisedById: string | null;
  raisedByName: string;
  notes: string | null;
  meetingMinutesId: string | null;
  createdAt: string;
  updatedAt: string;
  project?: { id: string; name: string };
}

export type ActionItemInput = Omit<
  ActionItem,
  | "id"
  | "projectId"
  | "dateClosed"
  | "raisedById"
  | "raisedByName"
  | "createdAt"
  | "updatedAt"
  | "project"
>;

export interface Stakeholder {
  id: string;
  projectId: string;
  name: string;
  organization: string | null;
  role: string | null;
  email: string | null;
  phone: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  interest?: number | null;
  influence?: number | null;
  currentEngagement?: string | null;
  desiredEngagement?: string | null;
  engagementActions?: string | null;
  engagementOwner?: string | null;
}

export type StakeholderInput = Omit<
  Stakeholder,
  "id" | "projectId" | "createdAt" | "updatedAt"
>;

export type PermitStatus = "PENDING" | "APPROVED" | "REJECTED";

export interface Permit {
  id: string;
  projectId: string;
  title: string;
  category: string | null;
  referenceNumber: string | null;
  issuingAuthority: string | null;
  status: PermitStatus;
  dateApplied: string | null;
  dateApproved: string | null;
  expiryDate: string | null;
  notes: string | null;
  createdById: string | null;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
  project?: { id: string; name: string };
}

export type PermitInput = Omit<
  Permit,
  "id" | "projectId" | "createdById" | "createdByName" | "createdAt" | "updatedAt" | "project"
>;

export type LessonType = "POSITIVE" | "NEGATIVE";

export interface LessonLearned {
  id: string;
  projectId: string | null;
  type: LessonType;
  title: string;
  category: string | null;
  description: string | null;
  recommendation: string | null;
  createdById: string | null;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
  // Null for a general lesson. assetType is its own for a general lesson;
  // a project lesson takes the project's.
  project?: {
    id: string;
    name: string;
    assetType: string | null;
    projectManager?: string | null;
    status?: string;
  } | null;
  assetType?: string | null;
  ownerName?: string | null;
  dueDate?: string | null;
  periscopeRef?: string | null;
  pscReviewed?: boolean;
}

export type LessonLearnedInput = Omit<
  LessonLearned,
  "id" | "projectId" | "createdById" | "createdByName" | "createdAt" | "updatedAt" | "project"
>;

export type SqeCategory = "SAFETY" | "QUALITY" | "ENVIRONMENT";

export type SqeSeverity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export type SqeStatus = "OPEN" | "IN_PROGRESS" | "CLOSED";

export type LimitType = "MAX" | "MIN";

export type SafetyInspectionStatus = "OPEN" | "IN_PROGRESS" | "CLOSED";

export type TenderMethod = "OPEN" | "SELECTIVE" | "DIRECT_ENGAGE" | "EXPRESSION_OF_INTEREST";

export type TenderStatus = "PLANNED" | "ISSUED" | "EVALUATION" | "AWARDED" | "CANCELLED";

export interface SearchResult {
  type: string;
  typeLabel: string;
  id: string;
  projectId: string;
  projectName: string;
  title: string;
  subtitle: string | null;
  date: string | null;
}

export interface SqeRecord {
  id: string;
  projectId: string;
  category: SqeCategory;
  severity: SqeSeverity;
  title: string;
  description: string | null;
  correctiveAction: string | null;
  dateOccurred: string;
  status: SqeStatus;
  dateClosed: string | null;
  reportedById: string | null;
  reportedByName: string;
  createdAt: string;
  updatedAt: string;
  project?: { id: string; name: string };
}

export type SqeRecordInput = Omit<
  SqeRecord,
  | "id"
  | "projectId"
  | "dateClosed"
  | "reportedById"
  | "reportedByName"
  | "createdAt"
  | "updatedAt"
  | "project"
>;

export type EotStatus = "SUBMITTED" | "APPROVED" | "REJECTED";

export interface EotClaim {
  id: string;
  projectId: string;
  reference: string | null;
  title: string;
  cause: string | null;
  description: string | null;
  daysClaimed: number;
  daysGranted: number | null;
  status: EotStatus;
  dateSubmitted: string;
  dateDecided: string | null;
  raisedById: string | null;
  raisedByName: string;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export type EotClaimInput = Omit<
  EotClaim,
  | "id"
  | "projectId"
  | "dateDecided"
  | "raisedById"
  | "raisedByName"
  | "createdAt"
  | "updatedAt"
>;

export type DelayStatus = "ONGOING" | "RESOLVED";

export interface Delay {
  id: string;
  projectId: string;
  title: string;
  category: string | null;
  description: string | null;
  responsibleParty: string | null;
  criticalPath: boolean;
  dateStarted: string;
  dateEnded: string | null;
  daysImpact: number | null;
  status: DelayStatus;
  mitigation: string | null;
  eotReference: string | null;
  notes: string | null;
  raisedById: string | null;
  raisedByName: string;
  createdAt: string;
  updatedAt: string;
}

export type DelayInput = Omit<
  Delay,
  "id" | "projectId" | "dateEnded" | "raisedById" | "raisedByName" | "createdAt" | "updatedAt"
> & { dateEnded: string | null };

export type ChecklistPhase = "COMMISSIONING" | "HANDOVER" | "PROCUREMENT";

export type ChecklistItemStatus =
  | "NOT_STARTED"
  | "IN_PROGRESS"
  | "COMPLETE"
  | "NOT_APPLICABLE";

export interface ChecklistItem {
  id: string;
  projectId: string;
  phase: ChecklistPhase;
  title: string;
  description: string | null;
  responsible: string | null;
  dueDate: string | null;
  completedDate: string | null;
  status: ChecklistItemStatus;
  notes: string | null;
  createdById: string | null;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export type ChecklistItemInput = Omit<
  ChecklistItem,
  | "id"
  | "projectId"
  | "completedDate"
  | "createdById"
  | "createdByName"
  | "createdAt"
  | "updatedAt"
>;

export type DefectStatus = "OPEN" | "RECTIFIED" | "VERIFIED" | "DISPUTED";

export interface DefectItem {
  id: string;
  projectId: string;
  title: string;
  description: string | null;
  location: string | null;
  category: string | null;
  assignedTo: string | null;
  dueDate: string | null;
  status: DefectStatus;
  dateRaised: string;
  dateClosed: string | null;
  retentionHeld: number | null;
  raisedById: string | null;
  raisedByName: string;
  // Whose contractor portal it shows in.
  contractorId: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  project?: { id: string; name: string };
}

export type DefectItemInput = Omit<
  DefectItem,
  | "id"
  | "projectId"
  | "dateClosed"
  | "raisedById"
  | "raisedByName"
  | "createdAt"
  | "updatedAt"
  | "project"
>;

export type PaymentClaimStatus = "SUBMITTED" | "CERTIFIED" | "DISPUTED" | "PAID";

export interface PaymentClaim {
  id: string;
  projectId: string;
  claimNumber: string;
  periodEnding: string | null;
  claimedAmount: number;
  certifiedAmount: number | null;
  status: PaymentClaimStatus;
  dateSubmitted: string;
  dateCertified: string | null;
  datePaid: string | null;
  raisedById: string | null;
  raisedByName: string;
  notes: string | null;
  // TRIM link or record number for the claim's documents.
  trimLink: string | null;
  contractId: string | null;
  createdAt: string;
  updatedAt: string;
  project?: { id: string; name: string };
}

export type PaymentClaimInput = Omit<
  PaymentClaim,
  | "id"
  | "projectId"
  | "dateCertified"
  | "datePaid"
  | "raisedById"
  | "raisedByName"
  | "createdAt"
  | "updatedAt"
  | "project"
>;

export type InsuranceWarrantyType = "INSURANCE" | "WARRANTY";

export interface InsuranceWarranty {
  id: string;
  projectId: string;
  type: InsuranceWarrantyType;
  title: string;
  provider: string | null;
  referenceNumber: string | null;
  coverageDetails: string | null;
  startDate: string | null;
  expiryDate: string | null;
  notes: string | null;
  createdById: string | null;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
  project?: { id: string; name: string };
}

export type InsuranceWarrantyInput = Omit<
  InsuranceWarranty,
  | "id"
  | "projectId"
  | "createdById"
  | "createdByName"
  | "createdAt"
  | "updatedAt"
  | "project"
>;

export type RfiStatus = "OPEN" | "ANSWERED" | "CLOSED";

export interface Rfi {
  id: string;
  projectId: string;
  rfiNumber: string;
  subject: string;
  question: string;
  response: string | null;
  // Whose contractor portal it shows in.
  contractorId: string | null;
  raisedTo: string | null;
  status: RfiStatus;
  dateRaised: string;
  dateRequired: string | null;
  dateAnswered: string | null;
  raisedById: string | null;
  raisedByName: string;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  trimLinks?: string[];
  project?: { id: string; name: string };
}

export type RfiInput = Omit<
  Rfi,
  | "id"
  | "projectId"
  | "dateAnswered"
  | "raisedById"
  | "raisedByName"
  | "createdAt"
  | "updatedAt"
  | "project"
>;

export type DocumentStatus = "DRAFT" | "FOR_REVIEW" | "APPROVED" | "SUPERSEDED";

export interface DocumentRecord {
  id: string;
  projectId: string;
  documentNumber: string;
  title: string;
  category: string | null;
  revision: string;
  status: DocumentStatus;
  issueDate: string | null;
  description: string | null;
  uploadedById: string | null;
  uploadedByName: string;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  project?: { id: string; name: string };
}

export type DocumentRecordInput = Omit<
  DocumentRecord,
  | "id"
  | "projectId"
  | "uploadedById"
  | "uploadedByName"
  | "createdAt"
  | "updatedAt"
  | "project"
>;

export type EnquiryCategory = "NOISE" | "TRAFFIC" | "DUST" | "ACCESS" | "OTHER";

export type EnquiryStatus = "OPEN" | "IN_PROGRESS" | "RESOLVED" | "CLOSED";

export interface CommunityEnquiry {
  id: string;
  projectId: string;
  reference: string | null;
  category: EnquiryCategory;
  source: string | null;
  contactName: string | null;
  contactDetails: string | null;
  description: string;
  dateReceived: string;
  status: EnquiryStatus;
  assignedTo: string | null;
  resolution: string | null;
  dateResolved: string | null;
  loggedById: string | null;
  loggedByName: string;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  project?: { id: string; name: string };
}

export type CommunityEnquiryInput = Omit<
  CommunityEnquiry,
  | "id"
  | "projectId"
  | "dateResolved"
  | "loggedById"
  | "loggedByName"
  | "createdAt"
  | "updatedAt"
  | "project"
>;

export type SubcontractorStatus = "ENGAGED" | "ACTIVE" | "COMPLETED" | "TERMINATED";

export interface Subcontractor {
  id: string;
  projectId: string;
  companyName: string;
  trade: string | null;
  contactName: string | null;
  contactDetails: string | null;
  contractValue: string | null;
  startDate: string | null;
  endDate: string | null;
  status: SubcontractorStatus;
  insuranceExpiry: string | null;
  notes: string | null;
  addedById: string | null;
  addedByName: string;
  createdAt: string;
  updatedAt: string;
  project?: { id: string; name: string };
}

export type SubcontractorInput = Omit<
  Subcontractor,
  | "id"
  | "projectId"
  | "addedById"
  | "addedByName"
  | "createdAt"
  | "updatedAt"
  | "project"
>;

export type ContractPartyType = "CONSULTANT" | "CONTRACTOR";
export type ContractStatus = "ACTIVE" | "COMPLETE" | "TERMINATED";

export interface ContractRecord {
  id: string;
  projectId: string;
  partyType: ContractPartyType;
  partyName: string;
  discipline: string | null;
  contractNumber: string | null;
  contractForm: string | null;
  contractValue: string | null;
  contingency: string | null;
  poNumber: string | null;
  provisionalItemsValue: string | null;
  retentionPercent: string | null;
  defectsLiabilityMonths: number | null;
  executionDate: string | null;
  startDate: string | null;
  completionDate: string | null;
  status: ContractStatus;
  notes: string | null;
  addedById: string | null;
  addedByName: string;
  createdAt: string;
  updatedAt: string;
  project?: { id: string; name: string };
  approvedBudget?: string | null;
  budgetApprovalRef?: string | null;
  securityType?: string | null;
  securityValue?: string | null;
  approvalDocRef?: string | null;
  tenderPackageId?: string | null;
}

export type ContractRecordInput = Omit<
  ContractRecord,
  | "id"
  | "projectId"
  | "addedById"
  | "addedByName"
  | "createdAt"
  | "updatedAt"
  | "project"
>;

export interface MeetingMinutes {
  id: string;
  projectId: string;
  title: string | null;
  meetingDate: string;
  meetingType: string | null;
  location: string | null;
  attendees: string | null;
  summary: string | null;
  nextMeetingDate: string | null;
  notes: string | null;
  recordedById: string | null;
  recordedByName: string;
  createdAt: string;
  updatedAt: string;
}

export type MeetingMinutesInput = Omit<
  MeetingMinutes,
  "id" | "projectId" | "recordedById" | "recordedByName" | "createdAt" | "updatedAt"
>;

export type CorrespondenceDirection = "INCOMING" | "OUTGOING";

export type CorrespondenceStatus = "OPEN" | "CLOSED";

export interface Correspondence {
  id: string;
  projectId: string;
  reference: string | null;
  direction: CorrespondenceDirection;
  correspondent: string;
  subject: string;
  summary: string | null;
  dateSent: string;
  responseDueDate: string | null;
  status: CorrespondenceStatus;
  dateClosed: string | null;
  notes: string | null;
  loggedById: string | null;
  loggedByName: string;
  createdAt: string;
  updatedAt: string;
  project?: { id: string; name: string };
}

export type CorrespondenceInput = Omit<
  Correspondence,
  | "id"
  | "projectId"
  | "dateClosed"
  | "loggedById"
  | "loggedByName"
  | "createdAt"
  | "updatedAt"
  | "project"
>;

export interface TrainingRecord {
  id: string;
  projectId: string;
  personName: string;
  company: string | null;
  trainingType: string;
  completionDate: string;
  expiryDate: string | null;
  certificateNumber: string | null;
  notes: string | null;
  recordedById: string | null;
  recordedByName: string;
  createdAt: string;
  updatedAt: string;
  project?: { id: string; name: string };
}

export type TrainingRecordInput = Omit<
  TrainingRecord,
  | "id"
  | "projectId"
  | "recordedById"
  | "recordedByName"
  | "createdAt"
  | "updatedAt"
  | "project"
>;

export interface PerformanceReview {
  id: string;
  projectId: string;
  revieweeName: string;
  reviewPeriod: string | null;
  reviewDate: string;
  qualityRating: number;
  safetyRating: number;
  timelinessRating: number;
  communicationRating: number;
  comments: string | null;
  reviewedById: string | null;
  reviewedByName: string;
  createdAt: string;
  updatedAt: string;
  project?: { id: string; name: string };
}

export type PerformanceReviewInput = Omit<
  PerformanceReview,
  | "id"
  | "projectId"
  | "reviewedById"
  | "reviewedByName"
  | "createdAt"
  | "updatedAt"
  | "project"
>;

export interface ToolboxTalk {
  id: string;
  projectId: string;
  talkDate: string;
  topic: string;
  conductedBy: string;
  attendees: string | null;
  keyPoints: string | null;
  notes: string | null;
  recordedById: string | null;
  recordedByName: string;
  createdAt: string;
  updatedAt: string;
  project?: { id: string; name: string };
}

export type ToolboxTalkInput = Omit<
  ToolboxTalk,
  | "id"
  | "projectId"
  | "recordedById"
  | "recordedByName"
  | "createdAt"
  | "updatedAt"
  | "project"
>;

export interface EnvironmentalMonitoringRecord {
  id: string;
  projectId: string;
  parameter: string;
  location: string | null;
  monitoringDate: string;
  readingValue: number;
  unit: string;
  limitValue: number | null;
  limitType: LimitType;
  correctiveAction: string | null;
  notes: string | null;
  monitoredById: string | null;
  monitoredByName: string;
  createdAt: string;
  updatedAt: string;
  project?: { id: string; name: string };
}

export type EnvironmentalMonitoringRecordInput = Omit<
  EnvironmentalMonitoringRecord,
  | "id"
  | "projectId"
  | "monitoredById"
  | "monitoredByName"
  | "createdAt"
  | "updatedAt"
  | "project"
>;

export interface SafetyInspection {
  id: string;
  projectId: string;
  inspectionDate: string;
  inspectionType: string;
  location: string | null;
  conductedBy: string;
  score: number | null;
  findings: string | null;
  correctiveAction: string | null;
  status: SafetyInspectionStatus;
  dateClosed: string | null;
  recordedById: string | null;
  recordedByName: string;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  project?: { id: string; name: string };
}

export type SafetyInspectionInput = Omit<
  SafetyInspection,
  | "id"
  | "projectId"
  | "dateClosed"
  | "recordedById"
  | "recordedByName"
  | "createdAt"
  | "updatedAt"
  | "project"
>;

export interface TenderCriterion {
  id: string;
  name: string;
  weight: number; // percent
  fromPrice: boolean; // scored from the tendered prices
}

export type TenderConflict = "NOT_DECLARED" | "NONE" | "DECLARED";

export interface TenderPanelMember {
  // Missing on panels saved before 5.14: read them through panelOf().
  id?: string;
  userId?: string | null; // their account, when they have one
  scoring?: boolean; // scores the tenders
  name: string;
  role: string;
  conflict: TenderConflict;
  note: string;
}

export interface TenderPackage {
  siteBriefingDate: string | null;
  targetAwardDate: string | null;
  validityDays: number | null;
  criteria: TenderCriterion[];
  panel: TenderPanelMember[];
  recommendationReason: string | null;
  awardApprovalRef: string | null;
  id: string;
  projectId: string;
  packageNumber: string | null;
  title: string;
  description: string | null;
  method: TenderMethod;
  status: TenderStatus;
  dateIssued: string | null;
  closingDate: string | null;
  submissionsReceived: number | null;
  estimatedValue: number | null;
  awardedTo: string | null;
  awardedValue: number | null;
  dateAwarded: string | null;
  managedById: string | null;
  managedByName: string;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  project?: { id: string; name: string };
}

export type TenderPackageInput = Omit<
  TenderPackage,
  | "id"
  | "projectId"
  | "dateAwarded"
  | "managedById"
  | "managedByName"
  | "createdAt"
  | "updatedAt"
  | "project"
>;

export interface UserOption {
  id: string;
  name: string;
}

export type ToolSuggestionCategory = "NEW_FEATURE" | "IMPROVEMENT" | "BUG" | "OTHER";
export type ToolSuggestionStatus = "OPEN" | "PLANNED" | "IN_PROGRESS" | "DONE" | "DECLINED";

export interface ToolSuggestion {
  id: string;
  title: string;
  description: string | null;
  category: ToolSuggestionCategory;
  status: ToolSuggestionStatus;
  response: string | null;
  createdById: string | null;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export type ToolSuggestionInput = Pick<
  ToolSuggestion,
  "title" | "description" | "category" | "status" | "response"
>;

export type TrimLinkKind = "TRIM" | "GENERAL";

export interface TrimLink {
  id: string;
  kind: TrimLinkKind;
  title: string;
  // A URL, or a TRIM record/container number.
  location: string;
  category: string | null;
  description: string | null;
  createdById: string | null;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export type TrimLinkInput = Pick<
  TrimLink,
  "kind" | "title" | "location" | "category" | "description"
>;

export type TenderStage = "INVITED" | "SUBMITTED" | "DECLINED";

export type TenderLogKind = "QUERY" | "ADDENDUM";

export interface TenderLogEntry {
  id: string;
  tenderPackageId: string;
  kind: TenderLogKind;
  reference: string | null;
  subject: string;
  detail: string | null;
  raisedBy: string | null;
  date: string;
  response: string | null;
  responseDate: string | null;
  createdById: string | null;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export type TenderLogInput = Pick<
  TenderLogEntry,
  "kind" | "reference" | "subject" | "detail" | "raisedBy" | "date" | "response" | "responseDate"
>;

// What's added with the award, for the new contract record.
export interface TenderContractInput {
  partyType: ContractPartyType;
  contractNumber: string;
  contractForm: string;
  poNumber: string;
  contingency: string;
  provisionalItemsValue: string;
  approvalDocRef: string;
}

export interface TenderAwardInput {
  submissionId: string | null;
  tendererName: string;
  awardedValue: string;
  dateAwarded: string;
  recommendationReason: string;
  // Where the award was approved, if not under Approvals.
  approvalRef: string | null;
  contract: TenderContractInput | null;
}

// Each panel member's own scores for a package, before the final ones are
// agreed. `hidden`: the others' are held back until you've finished yours.
export interface TenderPanelScores {
  tenderPackageId: string;
  toScore: string[]; // ids of members who haven't finished
  hidden: boolean;
  scores: { tenderSubmissionId: string; memberId: string; scores: Record<string, number> }[];
}

// What new tenders start from (Admin settings).
export interface TenderDefaults {
  marketToAwardMonths: number;
  criteria: TenderCriterion[];
}

// A tender on the Tenders page, with enough to say what it needs next.
export type PipelineTender = Omit<TenderPackage, "notes" | "description" | "recommendationReason" | "awardApprovalRef" | "managedById" | "updatedAt" | "project"> & {
  project: {
    id: string;
    name: string;
    projectManager: string | null;
    contracts: { partyName: string; tenderPackageId: string | null }[];
  };
  submissions: Omit<TenderSubmission, "notes">[];
  log: Pick<TenderLogEntry, "kind" | "responseDate">[];
  approval: Pick<ApprovalRequest, "status" | "approverName" | "subjectId" | "amount"> | null;
  panelToScore: number;
};

export interface TenderSubmission {
  stage: TenderStage;
  scores: Record<string, number>;
  outcomeAdvisedDate: string | null;
  id: string;
  tenderPackageId: string;
  tendererName: string;
  dateReceived: string | null;
  tenderPrice: string | null;
  conforming: boolean | null;
  score: string | null;
  rank: number | null;
  recommended: boolean;
  notes: string | null;
  createdById: string | null;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface TenderSubmissionInput {
  stage: TenderStage;
  scores: Record<string, number | null>;
  outcomeAdvisedDate: string | null;
  tendererName: string;
  dateReceived: string | null;
  tenderPrice: string | null;
  conforming: boolean | null;
  score: string | null;
  rank: string | null;
  recommended: boolean;
  notes: string | null;
}

// Returned with minutes (Word or PDF) attached to a meeting: the actions
// and decisions in the document, compared with what's on the project, to
// confirm before anything is added or changed.
export type ActionDestination = "task" | "action" | "decision";

export interface ActionCandidate {
  action: string;
  ownerInMinutes: string;
  // The same people by full name, where the attendees show who they are.
  owner: string;
  dueText: string;
  dueDate: string | null;
  // The project manager's own go to Tasks, others' to Actions & Decisions.
  destination: ActionDestination;
  state: "new" | "update" | "duplicate" | "closed";
  // What it repeats on the project, and what the minutes change about it.
  existing?: { kind: "task" | "action"; id: string; title: string; status: string; dueDate: string | null };
  changes?: { status?: "IN_PROGRESS" | "DONE"; dueDate?: string };
}

// A scanned document that's still being read.
export interface StillReading {
  reading: string;
  page: number;
  pages: number;
}

export interface ActionImportPreview {
  manager: string | null;
  fileName: string;
  found: number;
  candidates: ActionCandidate[];
}

// One ticked item sent back to be added, or to update what it repeats.
export interface ActionImportItem {
  action: string;
  owner: string;
  dueText: string;
  dueDate: string | null;
  destination: ActionDestination;
  closed: boolean;
  update?: { kind: "task" | "action"; id: string; status?: "IN_PROGRESS" | "DONE"; dueDate?: string };
}

// What was read from a minutes document to fill in the New Meeting form.
export interface MinutesDocumentRead {
  details: {
    title: string | null;
    meetingDate: string | null;
    meetingType: string | null;
    location: string | null;
    attendees: string | null;
    nextMeetingDate: string | null;
    summary: string | null;
    notes: string | null;
  };
  actions: number;
  decisions: number;
}

export type AttachmentUploadResult = Attachment & {
  actionImport?: ActionImportPreview | StillReading | { error: string };
};

// ---- 3.0: approvals, change history, comments ----------------------------------

// Who can approve variations, and up to what value (null: any amount).
export interface ApprovalLimits {
  on: boolean;
  people: { id: string; name: string; limit: number | null }[];
}

export type ApprovalStatus = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
export type ApprovalEntityType = "variation" | "paymentClaim" | "tenderAward";

export interface ApprovalRequest {
  id: string;
  projectId: string;
  entityType: ApprovalEntityType;
  entityId: string;
  entityLabel: string;
  subjectId: string | null; // the tender an award was asked for
  amount: string | null;
  requestedById: string | null;
  requestedByName: string;
  approverId: string;
  approverName: string;
  status: ApprovalStatus;
  note: string | null;
  decisionComment: string | null;
  decidedAt: string | null;
  createdAt: string;
  project?: { id: string; name: string };
}

export interface FieldChange {
  id: string;
  projectId: string;
  entityType: string;
  entityId: string;
  entityLabel: string;
  field: string;
  oldValue: string | null;
  newValue: string | null;
  userId: string | null;
  userName: string;
  createdAt: string;
}

export interface RecordComment {
  id: string;
  projectId: string;
  entityType: string;
  entityId: string;
  entityLabel: string;
  body: string;
  authorId: string | null;
  authorName: string;
  mentionIds: string[];
  createdAt: string;
  project?: { id: string; name: string };
}

export interface ReportStatus {
  projectId: string;
  projectName: string;
  projectManager: string | null;
  projectManagerId: string | null;
  hasReport: boolean;
  logged: boolean;
}

export type NoteColor = "yellow" | "blue" | "green" | "pink" | "purple" | "orange" | "slate";

export interface ProjectNote {
  id: string;
  projectId: string;
  title: string;
  body: string;
  tags: string[];
  color: NoteColor | null;
  pinned: boolean;
  createdById: string | null;
  createdByName: string;
  updatedByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export type ProjectNoteInput = Pick<ProjectNote, "title" | "body" | "tags" | "color" | "pinned">;

// What the all-projects lists leave out (backend/src/portfolioLists.ts):
// long text and bookkeeping only a project's own page shows. With this
// type, using one of them on the dashboard is a build error.
export type SlimOmitted =
  | "notes"
  | "updatedAt"
  | "createdById"
  | "raisedById"
  | "reportedById"
  | "loggedById"
  | "addedById"
  | "recordedById"
  | "reviewedById"
  | "monitoredById"
  | "managedById"
  | "impact"
  | "existingControls"
  | "targetLevel"
  | "treatmentStrategy"
  | "treatmentOwner"
  | "reviewFrequency"
  | "reportingRequired"
  | "movement"
  | "lastReviewedAt"
  | "mitigation"
  | "correctiveAction"
  | "cause"
  | "coverageDetails"
  | "question"
  | "response"
  | "trimLinks"
  | "trimLink"
  | "resolution"
  | "contactDetails"
  | "summary"
  | "findings"
  | "comments"
  | "description"
  | "createdByName"
  | "raisedByName"
  | "reportedByName"
  | "loggedByName"
  | "addedByName"
  | "recordedByName"
  | "reviewedByName"
  | "monitoredByName"
  | "managedByName"
  | "criteria"
  | "panel"
  | "recommendationReason"
  | "awardApprovalRef";
export type Slim<T> = Omit<T, SlimOmitted>;
// The enquiries list shows each description, so it's kept.
export type SlimEnquiry = Slim<CommunityEnquiry> & Pick<CommunityEnquiry, "description">;
