-- Additive only: two empty columns and one new table. Nothing existing is changed.
-- AlterTable
ALTER TABLE "ApprovalRequest" ADD COLUMN     "subjectId" TEXT;

-- AlterTable
ALTER TABLE "TenderPackage" ADD COLUMN     "awardApprovalRef" TEXT;

-- CreateTable
CREATE TABLE "TenderPanelScore" (
    "id" TEXT NOT NULL,
    "tenderSubmissionId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "scores" JSONB NOT NULL DEFAULT '{}',
    "enteredById" TEXT,
    "enteredByName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TenderPanelScore_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TenderPanelScore_tenderSubmissionId_memberId_key" ON "TenderPanelScore"("tenderSubmissionId", "memberId");

-- AddForeignKey
ALTER TABLE "TenderPanelScore" ADD CONSTRAINT "TenderPanelScore_tenderSubmissionId_fkey" FOREIGN KEY ("tenderSubmissionId") REFERENCES "TenderSubmission"("id") ON DELETE CASCADE ON UPDATE CASCADE;

