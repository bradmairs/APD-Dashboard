-- CreateEnum
CREATE TYPE "TenderStage" AS ENUM ('INVITED', 'SUBMITTED', 'DECLINED');

-- CreateEnum
CREATE TYPE "TenderLogKind" AS ENUM ('QUERY', 'ADDENDUM');

-- AlterTable
ALTER TABLE "ContractRecord" ADD COLUMN     "tenderPackageId" TEXT;

-- AlterTable
ALTER TABLE "TenderPackage" ADD COLUMN     "criteria" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "panel" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "recommendationReason" TEXT,
ADD COLUMN     "siteBriefingDate" TIMESTAMP(3),
ADD COLUMN     "targetAwardDate" TIMESTAMP(3),
ADD COLUMN     "validityDays" INTEGER;

-- AlterTable
ALTER TABLE "TenderSubmission" ADD COLUMN     "outcomeAdvisedDate" TIMESTAMP(3),
ADD COLUMN     "scores" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "stage" "TenderStage" NOT NULL DEFAULT 'SUBMITTED';

-- CreateTable
CREATE TABLE "TenderLogEntry" (
    "id" TEXT NOT NULL,
    "tenderPackageId" TEXT NOT NULL,
    "kind" "TenderLogKind" NOT NULL,
    "reference" TEXT,
    "subject" TEXT NOT NULL,
    "detail" TEXT,
    "raisedBy" TEXT,
    "date" TIMESTAMP(3) NOT NULL,
    "response" TEXT,
    "responseDate" TIMESTAMP(3),
    "createdById" TEXT,
    "createdByName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TenderLogEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TenderLogEntry_tenderPackageId_idx" ON "TenderLogEntry"("tenderPackageId");

-- CreateIndex
CREATE INDEX "ContractRecord_tenderPackageId_idx" ON "ContractRecord"("tenderPackageId");

-- AddForeignKey
ALTER TABLE "ContractRecord" ADD CONSTRAINT "ContractRecord_tenderPackageId_fkey" FOREIGN KEY ("tenderPackageId") REFERENCES "TenderPackage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenderLogEntry" ADD CONSTRAINT "TenderLogEntry_tenderPackageId_fkey" FOREIGN KEY ("tenderPackageId") REFERENCES "TenderPackage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenderLogEntry" ADD CONSTRAINT "TenderLogEntry_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

