import Stripe from "stripe";
import dotenv from "dotenv";
import { prisma } from "./prisma.js";

dotenv.config();

let stripeClient: Stripe | null = null;

function getStripe(): Stripe {
  if (!stripeClient) {
    const key = process.env.STRIPE_SECRET_KEY;
    if (!key) {
      throw new Error("STRIPE_SECRET_KEY is not configured.");
    }
    stripeClient = new Stripe(key, {
      apiVersion: "2024-12-18.acacia" as any,
    });
  }
  return stripeClient;
}

export const stripe: Stripe = new Proxy({} as Stripe, {
  get(_target, prop) {
    const client = getStripe();
    const value = Reflect.get(client, prop, client);
    return typeof value === "function" ? value.bind(client) : value;
  },
});

const REFUND_WINDOW_DAYS = 7;
const MAX_REFUND_MESSAGE_THRESHOLD = 300;

export type RefundEligibility =
  | { eligible: false; reason: string }
  | { eligible: true; paymentIntentId: string; proExpiresAt: Date | null };

export async function checkRefundEligibility(workspaceId: string): Promise<RefundEligibility> {
  const workspace = await prisma.workspace.findUnique({
    where: { id: workspaceId },
  });

  if (!workspace || workspace.plan !== "PRO" || !workspace.lastPaymentId) {
    return {
      eligible: false,
      reason: "No active paid 30-day Pro package found for this workspace.",
    };
  }

  // 1. Verify 7-day payment window
  const lastPayment = workspace.lastPaymentDate || workspace.cycleStartDate;
  const daysSincePayment = (Date.now() - new Date(lastPayment).getTime()) / (1000 * 60 * 60 * 24);

  if (daysSincePayment > REFUND_WINDOW_DAYS) {
    return {
      eligible: false,
      reason: `Refund window expired. Refunds can only be requested within ${REFUND_WINDOW_DAYS} days of purchase.`,
    };
  }

  // 2. Verify fair-use usage limit
  if (workspace.messagesUsed > MAX_REFUND_MESSAGE_THRESHOLD) {
    return {
      eligible: false,
      reason: `Refund policy threshold exceeded (${workspace.messagesUsed}/${MAX_REFUND_MESSAGE_THRESHOLD} AI messages used).`,
    };
  }

  return {
    eligible: true,
    paymentIntentId: workspace.lastPaymentId,
    proExpiresAt: workspace.proExpiresAt,
  };
}

const PRO_PERIOD_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Adds 30 prepaid days for a paid checkout. Returns false when this payment
 * was already applied (Stripe retries webhooks) or the workspace is gone.
 */
export async function applyProPayment(workspaceId: string, paymentIntentId: string) {
  try {
    return await prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ proExpiresAt: Date | null }[]>`
        SELECT "proExpiresAt" FROM "Workspace" WHERE "id" = ${workspaceId} FOR UPDATE
      `;
      if (rows.length === 0) return false;

      const now = new Date();
      const existingExpiry = rows[0].proExpiresAt;
      const currentExpiry = existingExpiry && existingExpiry > now ? existingExpiry : now;

      await tx.processedPayment.create({ data: { paymentIntentId, workspaceId } });
      await tx.workspace.update({
        where: { id: workspaceId },
        data: {
          plan: "PRO",
          proExpiresAt: new Date(currentExpiry.getTime() + PRO_PERIOD_MS),
          lastPaymentId: paymentIntentId,
          lastPaymentDate: now,
          messagesUsed: 0,
          cycleStartDate: now,
        },
      });
      return true;
    });
  } catch (err: any) {
    if (err?.code === "P2002") return false; // payment id already recorded
    throw err;
  }
}
