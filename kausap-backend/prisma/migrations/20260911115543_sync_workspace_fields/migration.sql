-- AlterTable
ALTER TABLE "Workspace" ADD COLUMN     "agentAnswerLength" TEXT NOT NULL DEFAULT 'concise',
ADD COLUMN     "agentEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "agentInstructions" TEXT,
ADD COLUMN     "agentLanguage" TEXT NOT NULL DEFAULT 'fil_en',
ADD COLUMN     "agentName" TEXT NOT NULL DEFAULT 'Kausap Assistant',
ADD COLUMN     "agentTone" TEXT NOT NULL DEFAULT 'friendly',
ADD COLUMN     "agentTransferToHuman" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "lastPaymentDate" TIMESTAMP(3),
ADD COLUMN     "lastPaymentId" TEXT,
ADD COLUMN     "proExpiresAt" TIMESTAMP(3);
