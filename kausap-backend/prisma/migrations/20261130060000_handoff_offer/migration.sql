-- AlterTable
ALTER TABLE "Workspace" ADD COLUMN "agentHandoffEnabled" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "ChatSession" ADD COLUMN "handoffOffered" BOOLEAN NOT NULL DEFAULT false;
