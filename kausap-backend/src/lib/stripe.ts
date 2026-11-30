import Stripe from "stripe";
import dotenv from "dotenv";
import { prisma } from "./prisma.js";

dotenv.config();

export const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || "", {
  apiVersion: "2024-12-18.acacia" as any,
});

const REFUND_WINDOW_DAYS = 7;
const MAX_REFUND_MESSAGE_THRESHOLD = 300;

export async function checkRefundEligibility(workspaceId: string) {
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
  };
}

const PRO_PERIOD_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Adds 30 prepaid days for a paid checkout. Returns false when this payment
 * was already applied (Stripe retries webhooks) or the workspace is gone.
 */
export async function applyProPayment(workspaceId: string, paymentIntentId: string) {
  const workspace = await prisma.workspace.findUnique({ where: { id: workspaceId } });
  if (!workspace) return false;

  const now = new Date();
  const currentExpiry =
    workspace.proExpiresAt && workspace.proExpiresAt > now ? workspace.proExpiresAt : now;

  try {
    // Recording the payment and granting the days succeed or fail together.
    await prisma.$transaction([
      prisma.processedPayment.create({ data: { paymentIntentId, workspaceId } }),
      prisma.workspace.update({
        where: { id: workspaceId },
        data: {
          plan: "PRO",
          proExpiresAt: new Date(currentExpiry.getTime() + PRO_PERIOD_MS),
          lastPaymentId: paymentIntentId,
          lastPaymentDate: now,
          messagesUsed: 0,
        },
      }),
    ]);
    return true;
  } catch (err: any) {
    if (err?.code === "P2002") return false; // payment id already recorded
    throw err;
  }
}
