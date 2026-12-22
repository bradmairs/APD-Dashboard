-- AlterTable
ALTER TABLE "Attachment" ADD COLUMN     "defectId" TEXT;

-- AlterTable
ALTER TABLE "DefectItem" ADD COLUMN     "contractorId" TEXT;

-- AlterTable
ALTER TABLE "Rfi" ADD COLUMN     "contractorId" TEXT;

-- CreateTable
CREATE TABLE "ContractorAccount" (
    "id" TEXT NOT NULL,
    "company" TEXT NOT NULL,
    "contactName" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "sessionEpoch" INTEGER NOT NULL DEFAULT 0,
    "setupTokenHash" TEXT,
    "setupExpiresAt" TIMESTAMP(3),
    "lastSignInAt" TIMESTAMP(3),
    "createdByName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContractorAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContractorAccess" (
    "id" TEXT NOT NULL,
    "contractorId" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContractorAccess_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ContractorAccount_email_key" ON "ContractorAccount"("email");

-- CreateIndex
CREATE UNIQUE INDEX "ContractorAccount_setupTokenHash_key" ON "ContractorAccount"("setupTokenHash");

-- CreateIndex
CREATE INDEX "ContractorAccess_contractId_idx" ON "ContractorAccess"("contractId");

-- CreateIndex
CREATE UNIQUE INDEX "ContractorAccess_contractorId_contractId_key" ON "ContractorAccess"("contractorId", "contractId");

-- CreateIndex
CREATE INDEX "Attachment_defectId_idx" ON "Attachment"("defectId");

-- CreateIndex
CREATE INDEX "DefectItem_contractorId_idx" ON "DefectItem"("contractorId");

-- CreateIndex
CREATE INDEX "Rfi_contractorId_idx" ON "Rfi"("contractorId");

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_defectId_fkey" FOREIGN KEY ("defectId") REFERENCES "DefectItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DefectItem" ADD CONSTRAINT "DefectItem_contractorId_fkey" FOREIGN KEY ("contractorId") REFERENCES "ContractorAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Rfi" ADD CONSTRAINT "Rfi_contractorId_fkey" FOREIGN KEY ("contractorId") REFERENCES "ContractorAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContractorAccess" ADD CONSTRAINT "ContractorAccess_contractorId_fkey" FOREIGN KEY ("contractorId") REFERENCES "ContractorAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContractorAccess" ADD CONSTRAINT "ContractorAccess_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "ContractRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;

