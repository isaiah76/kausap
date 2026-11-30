-- CreateEnum
CREATE TYPE "DocumentSource" AS ENUM ('FILE', 'URL', 'SHEET');

-- AlterTable
ALTER TABLE "Document" ADD COLUMN "sourceType" "DocumentSource" NOT NULL DEFAULT 'FILE',
ADD COLUMN "sourceUrl" TEXT,
ADD COLUMN "lastSyncedAt" TIMESTAMP(3);
