import { prisma } from "./prisma.js";
import { getAiConfig } from "./aiConfig.js";

export const PLAN_CONFIG = {
  STARTER: {
    name: "Free",
    get model(): string {
      return getAiConfig().chat.starterModel;
    },
    maxMonthlyMessages: 100,
    maxDocuments: 5,
    allowSocialConnections: false,
  },
  PRO: {
    name: "Pro",
    get model(): string {
      return getAiConfig().chat.proModel;
    },
    maxMonthlyMessages: 60000,
    maxDocuments: 100,
    allowSocialConnections: true,
  },
} as const;

export async function getActiveWorkspaceUsage(workspaceId: string) {
  const workspace = await prisma.workspace.findUnique({
    where: { id: workspaceId },
  });

  if (!workspace) throw new Error("Workspace not found");

  const now = new Date();
  let currentPlan = workspace.plan;
  let shouldUpdate = false;
  const updateData: any = {};

  // 1. Auto-downgrade if 30-day prepaid Pro period has elapsed
  if (workspace.plan === "PRO") {
    const isExpired =
      workspace.proExpiresAt !== null && new Date(workspace.proExpiresAt).getTime() <= now.getTime();

    if (isExpired) {
      console.warn(
        `[plan] Auto-downgrading workspace ${workspaceId} from PRO to STARTER — ` +
          `proExpiresAt was ${workspace.proExpiresAt ? new Date(workspace.proExpiresAt).toISOString() : "null"}.`,
      );
      currentPlan = "STARTER";
      updateData.plan = "STARTER";
      updateData.proExpiresAt = null;
      shouldUpdate = true;
    }
  }

  // 2. Reset 30-day message cycle counter
  const cycleDays =
    (now.getTime() - new Date(workspace.cycleStartDate).getTime()) / (1000 * 3600 * 24);

  if (cycleDays >= 30) {
    updateData.messagesUsed = 0;
    updateData.cycleStartDate = now;
    shouldUpdate = true;
  }

  if (shouldUpdate) {
    return prisma.workspace.update({
      where: { id: workspaceId },
      data: updateData,
    });
  }

  return { ...workspace, plan: currentPlan };
}

export async function getActiveWorkspacePlan(workspaceId: string) {
  const workspace = await getActiveWorkspaceUsage(workspaceId);
  const now = new Date();

  const isPro =
    workspace.plan === "PRO" &&
    (workspace.proExpiresAt === null || new Date(workspace.proExpiresAt).getTime() > now.getTime());

  const daysRemaining =
    isPro && workspace.proExpiresAt
      ? Math.max(
          0,
          Math.ceil(
            (new Date(workspace.proExpiresAt).getTime() - now.getTime()) / (1000 * 60 * 60 * 24),
          ),
        )
      : 0;

  return {
    plan: workspace.plan,
    isPro,
    daysRemaining,
    workspace,
  };
}

export async function consumeAiMessage(workspaceId: string) {
  const workspace = await getActiveWorkspaceUsage(workspaceId);
  const limit = PLAN_CONFIG[workspace.plan].maxMonthlyMessages;

  // Atomic conditional increment: the WHERE clause is checked and the row
  // updated in a single statement, so two concurrent requests can't both
  // pass a separate "is it under the limit?" check before either writes.
  const rows = await prisma.$queryRaw<{ messagesUsed: number }[]>`
    UPDATE "Workspace"
    SET "messagesUsed" = "messagesUsed" + 1
    WHERE "id" = ${workspaceId} AND "messagesUsed" < ${limit}
    RETURNING "messagesUsed"
  `;

  if (rows.length === 0) {
    return { allowed: false, remaining: 0, plan: workspace.plan };
  }

  return {
    allowed: true,
    remaining: Math.max(0, limit - rows[0].messagesUsed),
    plan: workspace.plan,
  };
}

// Gives back one message when the AI reply failed before reaching the customer.
export async function refundAiMessage(workspaceId: string) {
  await prisma.$executeRaw`
    UPDATE "Workspace"
    SET "messagesUsed" = "messagesUsed" - 1
    WHERE "id" = ${workspaceId} AND "messagesUsed" > 0
  `;
}
