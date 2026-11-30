-- CreateTable
CREATE TABLE "ProcessedPayment" (
    "paymentIntentId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProcessedPayment_pkey" PRIMARY KEY ("paymentIntentId")
);

-- Payments applied before this table existed.
INSERT INTO "ProcessedPayment" ("paymentIntentId", "workspaceId")
SELECT "lastPaymentId", "id" FROM "Workspace" WHERE "lastPaymentId" IS NOT NULL
ON CONFLICT DO NOTHING;
