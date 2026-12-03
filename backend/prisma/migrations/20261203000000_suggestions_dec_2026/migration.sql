-- Contracts: security and approval document reference
ALTER TABLE "ContractRecord" ADD COLUMN     "securityType" TEXT,
ADD COLUMN     "securityValue" DECIMAL(14,2),
ADD COLUMN     "approvalDocRef" TEXT;

-- RFIs: TRIM links and attachments
ALTER TABLE "Rfi" ADD COLUMN     "trimLinks" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Attachment" ADD COLUMN     "rfiId" TEXT;
CREATE INDEX "Attachment_rfiId_idx" ON "Attachment"("rfiId");
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_rfiId_fkey" FOREIGN KEY ("rfiId") REFERENCES "Rfi"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Lessons learned: general lessons (no project) and their asset type
ALTER TABLE "LessonLearned" ALTER COLUMN "projectId" DROP NOT NULL;
ALTER TABLE "LessonLearned" ADD COLUMN     "assetType" TEXT;

-- Project amendments
CREATE TABLE "ProjectAmendment" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "previousValue" TEXT,
    "newValue" TEXT,
    "reason" TEXT,
    "approvalRef" TEXT,
    "effectiveDate" TIMESTAMP(3) NOT NULL,
    "createdById" TEXT,
    "createdByName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProjectAmendment_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ProjectAmendment_projectId_effectiveDate_idx" ON "ProjectAmendment"("projectId", "effectiveDate");
ALTER TABLE "ProjectAmendment" ADD CONSTRAINT "ProjectAmendment_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Password-locked project sections
CREATE TABLE "SectionLock" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "section" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "setById" TEXT,
    "setByName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SectionLock_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SectionLock_projectId_section_key" ON "SectionLock"("projectId", "section");
ALTER TABLE "SectionLock" ADD CONSTRAINT "SectionLock_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
