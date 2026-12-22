-- AlterTable
ALTER TABLE "User" ADD COLUMN     "sessionEpoch" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "RecycledItem" (
    "id" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "projectId" TEXT,
    "projectName" TEXT,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "data" JSONB NOT NULL,
    "deletedById" TEXT,
    "deletedByName" TEXT NOT NULL,
    "deletedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecycledItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RecycledItem_deletedAt_idx" ON "RecycledItem"("deletedAt");

-- CreateIndex
CREATE INDEX "RecycledItem_recordId_idx" ON "RecycledItem"("recordId");

-- CreateIndex
CREATE INDEX "RecycledItem_projectId_idx" ON "RecycledItem"("projectId");

