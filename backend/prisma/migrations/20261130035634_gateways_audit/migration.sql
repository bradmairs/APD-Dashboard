-- AlterTable
ALTER TABLE "ContractRecord" ADD COLUMN     "approvedBudget" DECIMAL(14,2),
ADD COLUMN     "budgetApprovalRef" TEXT;

-- AlterTable
ALTER TABLE "LessonLearned" ADD COLUMN     "dueDate" TIMESTAMP(3),
ADD COLUMN     "ownerName" TEXT,
ADD COLUMN     "periscopeRef" TEXT,
ADD COLUMN     "pscReviewed" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Risk" ADD COLUMN     "existingControls" TEXT,
ADD COLUMN     "impact" TEXT,
ADD COLUMN     "lastReviewedAt" TIMESTAMP(3),
ADD COLUMN     "movement" TEXT,
ADD COLUMN     "reportingRequired" TEXT,
ADD COLUMN     "reviewFrequency" TEXT,
ADD COLUMN     "targetLevel" TEXT,
ADD COLUMN     "treatmentOwner" TEXT,
ADD COLUMN     "treatmentStrategy" TEXT;

-- AlterTable
ALTER TABLE "Stakeholder" ADD COLUMN     "currentEngagement" TEXT,
ADD COLUMN     "desiredEngagement" TEXT,
ADD COLUMN     "engagementActions" TEXT,
ADD COLUMN     "engagementOwner" TEXT,
ADD COLUMN     "influence" INTEGER,
ADD COLUMN     "interest" INTEGER;

-- AlterTable
ALTER TABLE "Variation" ADD COLUMN     "approvalReference" TEXT,
ADD COLUMN     "contractId" TEXT,
ADD COLUMN     "fundedFrom" TEXT;

-- CreateTable
CREATE TABLE "ProjectSizing" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "pathway" TEXT NOT NULL DEFAULT 'STANDARD',
    "businessArea" TEXT,
    "proposalAuthor" TEXT,
    "dateAssessed" TIMESTAMP(3),
    "assessmentStage" TEXT,
    "ratings" JSONB NOT NULL DEFAULT '{}',
    "comments" JSONB NOT NULL DEFAULT '{}',
    "score" DOUBLE PRECISION,
    "calculatedCategory" TEXT,
    "adjustedCategory" TEXT,
    "adjustmentReason" TEXT,
    "adjustmentApprovedBy" TEXT,
    "adjustmentDate" TIMESTAMP(3),
    "updatedByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProjectSizing_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GatewayAssessment" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "gateway" INTEGER NOT NULL,
    "handover" TEXT,
    "assessmentDate" TIMESTAMP(3),
    "preparedBy" TEXT,
    "answers" JSONB NOT NULL DEFAULT '{}',
    "endorsements" JSONB NOT NULL DEFAULT '{}',
    "handoverAnswers" JSONB NOT NULL DEFAULT '{}',
    "receivingLead" TEXT,
    "handoverAcceptedDate" TIMESTAMP(3),
    "recommendation" TEXT,
    "conditions" TEXT,
    "pscChair" TEXT,
    "pscDecision" TEXT,
    "pscDate" TIMESTAMP(3),
    "delegateName" TEXT,
    "delegateDecision" TEXT,
    "delegateDate" TIMESTAMP(3),
    "updatedByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GatewayAssessment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GatewayDocument" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "docKey" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'NOT_STARTED',
    "link" TEXT,
    "reviewedBy" TEXT,
    "reviewDate" TIMESTAMP(3),
    "notes" TEXT,
    "updatedByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GatewayDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Benefit" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "reference" TEXT,
    "originalProblem" TEXT,
    "description" TEXT NOT NULL,
    "metrics" TEXT,
    "timeframe" TEXT,
    "ownerName" TEXT,
    "status" TEXT NOT NULL DEFAULT 'TOO_EARLY',
    "comments" TEXT,
    "createdByName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Benefit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QualityRequirement" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "reference" TEXT,
    "deliverable" TEXT NOT NULL,
    "requirementType" TEXT,
    "consequence" TEXT,
    "acceptanceCriteria" TEXT,
    "evidenceRequired" TEXT,
    "status" TEXT NOT NULL DEFAULT 'NOT_STARTED',
    "ownerName" TEXT,
    "reviewer" TEXT,
    "comments" TEXT,
    "createdByName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QualityRequirement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LandIssue" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "landowner" TEXT NOT NULL,
    "propertyAddress" TEXT,
    "description" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "dateIdentified" TIMESTAMP(3),
    "targetResolutionDate" TIMESTAMP(3),
    "comments" TEXT,
    "createdByName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LandIssue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditCheck" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "checkKey" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "note" TEXT,
    "updatedByName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AuditCheck_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProjectSizing_projectId_key" ON "ProjectSizing"("projectId");

-- CreateIndex
CREATE INDEX "GatewayAssessment_projectId_idx" ON "GatewayAssessment"("projectId");

-- CreateIndex
CREATE UNIQUE INDEX "GatewayAssessment_projectId_gateway_key" ON "GatewayAssessment"("projectId", "gateway");

-- CreateIndex
CREATE INDEX "GatewayDocument_projectId_idx" ON "GatewayDocument"("projectId");

-- CreateIndex
CREATE UNIQUE INDEX "GatewayDocument_projectId_docKey_key" ON "GatewayDocument"("projectId", "docKey");

-- CreateIndex
CREATE INDEX "Benefit_projectId_idx" ON "Benefit"("projectId");

-- CreateIndex
CREATE INDEX "QualityRequirement_projectId_idx" ON "QualityRequirement"("projectId");

-- CreateIndex
CREATE INDEX "LandIssue_projectId_idx" ON "LandIssue"("projectId");

-- CreateIndex
CREATE INDEX "AuditCheck_projectId_idx" ON "AuditCheck"("projectId");

-- CreateIndex
CREATE UNIQUE INDEX "AuditCheck_projectId_checkKey_key" ON "AuditCheck"("projectId", "checkKey");

-- AddForeignKey
ALTER TABLE "Variation" ADD CONSTRAINT "Variation_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "ContractRecord"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectSizing" ADD CONSTRAINT "ProjectSizing_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GatewayAssessment" ADD CONSTRAINT "GatewayAssessment_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GatewayDocument" ADD CONSTRAINT "GatewayDocument_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Benefit" ADD CONSTRAINT "Benefit_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QualityRequirement" ADD CONSTRAINT "QualityRequirement_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LandIssue" ADD CONSTRAINT "LandIssue_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditCheck" ADD CONSTRAINT "AuditCheck_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
