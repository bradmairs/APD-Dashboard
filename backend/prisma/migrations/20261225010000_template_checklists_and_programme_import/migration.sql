-- AlterTable
ALTER TABLE "Milestone" ADD COLUMN     "programmeUid" TEXT;

-- AlterTable
ALTER TABLE "TaskTemplate" ADD COLUMN     "checklist" JSONB NOT NULL DEFAULT '[]';
