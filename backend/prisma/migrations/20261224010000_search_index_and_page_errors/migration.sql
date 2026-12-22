-- Lets the search box look words up instead of reading every record (pg_trgm
-- comes with PostgreSQL). Only adds indexes and one new table.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- CreateTable
CREATE TABLE "PageError" (
    "id" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "detail" TEXT,
    "page" TEXT NOT NULL,
    "appVersion" TEXT NOT NULL,
    "browser" TEXT NOT NULL,
    "userName" TEXT,
    "count" INTEGER NOT NULL DEFAULT 1,
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "PageError_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PageError_fingerprint_key" ON "PageError"("fingerprint");

-- CreateIndex
CREATE INDEX "PageError_lastSeenAt_idx" ON "PageError"("lastSeenAt");

-- CreateIndex
CREATE INDEX "ActionItem_search_idx" ON "ActionItem" USING GIN ("title" gin_trgm_ops, "description" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "ArchiveLink_search_idx" ON "ArchiveLink" USING GIN ("label" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "ChecklistItem_search_idx" ON "ChecklistItem" USING GIN ("title" gin_trgm_ops, "description" gin_trgm_ops, "responsible" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "CommunityEnquiry_search_idx" ON "CommunityEnquiry" USING GIN ("description" gin_trgm_ops, "contactName" gin_trgm_ops, "reference" gin_trgm_ops, "source" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "ContractRecord_search_idx" ON "ContractRecord" USING GIN ("partyName" gin_trgm_ops, "contractNumber" gin_trgm_ops, "discipline" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "Correspondence_search_idx" ON "Correspondence" USING GIN ("subject" gin_trgm_ops, "summary" gin_trgm_ops, "correspondent" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "DefectItem_search_idx" ON "DefectItem" USING GIN ("title" gin_trgm_ops, "description" gin_trgm_ops, "location" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "Delay_search_idx" ON "Delay" USING GIN ("title" gin_trgm_ops, "category" gin_trgm_ops, "description" gin_trgm_ops, "responsibleParty" gin_trgm_ops, "eotReference" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "DocumentRecord_search_idx" ON "DocumentRecord" USING GIN ("documentNumber" gin_trgm_ops, "title" gin_trgm_ops, "description" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "EnvironmentalMonitoringRecord_search_idx" ON "EnvironmentalMonitoringRecord" USING GIN ("parameter" gin_trgm_ops, "location" gin_trgm_ops, "correctiveAction" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "EotClaim_search_idx" ON "EotClaim" USING GIN ("title" gin_trgm_ops, "reference" gin_trgm_ops, "cause" gin_trgm_ops, "description" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "InsuranceWarranty_search_idx" ON "InsuranceWarranty" USING GIN ("title" gin_trgm_ops, "provider" gin_trgm_ops, "referenceNumber" gin_trgm_ops, "coverageDetails" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "LessonLearned_search_idx" ON "LessonLearned" USING GIN ("title" gin_trgm_ops, "description" gin_trgm_ops, "recommendation" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "MeetingMinutes_search_idx" ON "MeetingMinutes" USING GIN ("title" gin_trgm_ops, "meetingType" gin_trgm_ops, "summary" gin_trgm_ops, "notes" gin_trgm_ops, "attendees" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "Milestone_search_idx" ON "Milestone" USING GIN ("taskActivity" gin_trgm_ops, "wbsItem" gin_trgm_ops, "notes" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "PaymentClaim_search_idx" ON "PaymentClaim" USING GIN ("claimNumber" gin_trgm_ops, "notes" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "PerformanceReview_search_idx" ON "PerformanceReview" USING GIN ("revieweeName" gin_trgm_ops, "reviewPeriod" gin_trgm_ops, "comments" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "Permit_search_idx" ON "Permit" USING GIN ("title" gin_trgm_ops, "referenceNumber" gin_trgm_ops, "issuingAuthority" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "Project_search_idx" ON "Project" USING GIN ("name" gin_trgm_ops, "description" gin_trgm_ops, "location" gin_trgm_ops, "contractor" gin_trgm_ops, "bpRefNo" gin_trgm_ops, "projectNumber" gin_trgm_ops, "consultant" gin_trgm_ops, "trimFolder" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "ProjectNote_search_idx" ON "ProjectNote" USING GIN ("title" gin_trgm_ops, "body" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "ProjectNote_tags_idx" ON "ProjectNote" USING GIN ("tags");

-- CreateIndex
CREATE INDEX "Rfi_search_idx" ON "Rfi" USING GIN ("rfiNumber" gin_trgm_ops, "subject" gin_trgm_ops, "question" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "Risk_search_idx" ON "Risk" USING GIN ("title" gin_trgm_ops, "description" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "SafetyInspection_search_idx" ON "SafetyInspection" USING GIN ("inspectionType" gin_trgm_ops, "location" gin_trgm_ops, "findings" gin_trgm_ops, "conductedBy" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "SiteVisit_search_idx" ON "SiteVisit" USING GIN ("location" gin_trgm_ops, "notes" gin_trgm_ops, "discussionNotes" gin_trgm_ops, "outcomesAndActions" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "SqeRecord_search_idx" ON "SqeRecord" USING GIN ("title" gin_trgm_ops, "description" gin_trgm_ops, "correctiveAction" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "Stakeholder_search_idx" ON "Stakeholder" USING GIN ("name" gin_trgm_ops, "organization" gin_trgm_ops, "role" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "Subcontractor_search_idx" ON "Subcontractor" USING GIN ("companyName" gin_trgm_ops, "trade" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "Task_search_idx" ON "Task" USING GIN ("title" gin_trgm_ops, "description" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "TenderPackage_search_idx" ON "TenderPackage" USING GIN ("title" gin_trgm_ops, "packageNumber" gin_trgm_ops, "description" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "ToolboxTalk_search_idx" ON "ToolboxTalk" USING GIN ("topic" gin_trgm_ops, "conductedBy" gin_trgm_ops, "keyPoints" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "TrainingRecord_search_idx" ON "TrainingRecord" USING GIN ("personName" gin_trgm_ops, "trainingType" gin_trgm_ops, "company" gin_trgm_ops, "certificateNumber" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "Variation_search_idx" ON "Variation" USING GIN ("title" gin_trgm_ops, "description" gin_trgm_ops, "reference" gin_trgm_ops);

