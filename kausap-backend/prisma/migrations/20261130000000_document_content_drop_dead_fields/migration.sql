-- Keep the original document text so editing does not re-join overlapping chunks.
ALTER TABLE "Document" ADD COLUMN "content" TEXT;

-- Trigger-word handoff and the transfer-to-human flag were removed from the worker.
ALTER TABLE "ConnectedPage" DROP COLUMN "handoffTrigger";
ALTER TABLE "Workspace" DROP COLUMN "agentTransferToHuman";
