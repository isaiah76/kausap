import { Router, Response } from "express";
import type Stripe from "stripe";
import { requireAuth, requireOwner, AuthRequest } from "../middleware/auth.js";
import { prisma } from "../lib/prisma.js";
import { stripe, checkRefundEligibility, applyProPayment } from "../lib/stripe.js";
import { getActiveWorkspacePlan } from "../lib/limits.js";
import { idempotent } from "../middleware/idempotency.js";

export const billingRouter = Router();

const FRONTEND_URL = process.env.FRONTEND_URL || "http://localhost:5173";

// Private beta: no business license yet, so real payments must not be
// processed. Defaults to blocked (fail closed) — must be explicitly set to
// "true" to accept checkout requests once that's actually in place.
const PAYMENTS_ENABLED = process.env.PAYMENTS_ENABLED === "true";

// 1. Fetch current prepaid billing status
billingRouter.get("/status", requireAuth, async (req: AuthRequest, res: Response): Promise<any> => {
  try {
    const workspaceId = req.user?.workspaceId!;
    const status = await getActiveWorkspacePlan(workspaceId);

    return res.json({
      plan: status.plan,
      isPro: status.isPro,
      daysRemaining: status.daysRemaining,
      proExpiresAt: status.workspace.proExpiresAt || null,
      messagesUsed: status.workspace.messagesUsed || 0,
      lastPaymentDate: status.workspace.lastPaymentDate || null,
    });
  } catch (err) {
    return res.status(500).json({ error: "Failed to fetch billing status" });
  }
});

// 2. Create Stripe Checkout Session (One-Time 30-Day Prepaid Charge)
billingRouter.post(
  "/checkout",
  requireAuth,
  requireOwner,
  idempotent,
  async (req: AuthRequest, res: Response): Promise<any> => {
    if (!PAYMENTS_ENABLED) {
      return res.status(403).json({
        error: "Payments are not available yet — Kausap is currently in private beta.",
        code: "PAYMENTS_DISABLED",
      });
    }

    try {
      const workspaceId = req.user?.workspaceId!;
      const user = await prisma.user.findUnique({
        where: { id: req.user?.userId },
      });

      if (!user) return res.status(401).json({ error: "Unauthorized" });

      const session = await stripe.checkout.sessions.create({
        mode: "payment",
        customer_email: user.email,
        payment_method_types: ["card"],
        line_items: [
          {
            price_data: {
              currency: "php",
              unit_amount: 149900, // ₱1,499.00
              product_data: {
                name: "Kausap Pro (30 Days Prepaid Access)",
                description:
                  "30 days of 60,000 AI responses, unlimited Facebook Page connections, and live agent inbox takeover.",
              },
            },
            quantity: 1,
          },
        ],
        success_url: `${FRONTEND_URL}?billing=success`,
        cancel_url: `${FRONTEND_URL}?billing=cancelled`,
        metadata: {
          workspaceId,
          userId: user.id,
        },
      });

      return res.json({ url: session.url });
    } catch (error: any) {
      console.error("Stripe Checkout Error:", error);
      return res.status(500).json({ error: error.message || "Failed to create checkout session" });
    }
  },
);

// 3. Process 7-Day Refund Policy
billingRouter.post(
  "/refund",
  requireAuth,
  requireOwner,
  idempotent,
  async (req: AuthRequest, res: Response): Promise<any> => {
    try {
      const workspaceId = req.user?.workspaceId!;
      const eligibility = await checkRefundEligibility(workspaceId);

      if (!eligibility.eligible) {
        return res.status(400).json({ error: eligibility.reason });
      }

      const claimed = await prisma.workspace.updateMany({
        where: { id: workspaceId, lastPaymentId: eligibility.paymentIntentId },
        data: {
          plan: "STARTER",
          proExpiresAt: null,
          lastPaymentId: null,
        },
      });
      if (claimed.count === 0) {
        return res.status(409).json({ error: "Refund is already being processed." });
      }

      let refund: Stripe.Refund;
      try {
        refund = await stripe.refunds.create(
          {
            payment_intent: eligibility.paymentIntentId,
            reason: "requested_by_customer",
          },
          { idempotencyKey: `refund:${eligibility.paymentIntentId}` },
        );
      } catch (stripeErr) {
        await prisma.workspace
          .update({
            where: { id: workspaceId },
            data: {
              plan: "PRO",
              proExpiresAt: eligibility.proExpiresAt,
              lastPaymentId: eligibility.paymentIntentId,
            },
          })
          .catch((e) => console.error("Failed to restore workspace after refund error:", e));
        throw stripeErr;
      }

      return res.json({
        success: true,
        message:
          "Refund processed successfully via Stripe. Your workspace has been downgraded to the Starter tier.",
        refundId: refund.id,
      });
    } catch (error: any) {
      console.error("Stripe Refund Error:", error);
      return res.status(500).json({ error: error.message || "Failed to process refund" });
    }
  },
);

// 4. Webhook: Add 30 days to workspace upon completed payment
billingRouter.post("/webhook", async (req: any, res: Response): Promise<any> => {
  const sig = req.headers["stripe-signature"];
  const endpointSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!endpointSecret) {
    // Fail closed: never trust an unverified body. A missing secret is a
    // misconfiguration, not a reason to accept unsigned webhook payloads.
    console.error("STRIPE_WEBHOOK_SECRET is not configured — rejecting webhook.");
    return res.status(500).send("Webhook not configured");
  }

  if (!sig) {
    return res.status(400).send("Missing stripe-signature header");
  }

  let event: Stripe.Event;

  try {
    event = stripe.webhooks.constructEvent(
      req.rawBody || JSON.stringify(req.body),
      sig,
      endpointSecret,
    );
  } catch (err: any) {
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.Checkout.Session;
    const workspaceId = session.metadata?.workspaceId;
    const paymentIntentId =
      typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id;

    if (workspaceId && paymentIntentId && session.payment_status === "paid") {
      const applied = await applyProPayment(workspaceId, paymentIntentId);
      console.log(
        applied
          ? `✅ [Stripe] Added 30 prepaid days to Workspace ${workspaceId}.`
          : `[Stripe] Payment ${paymentIntentId} already applied or workspace missing — ignoring.`,
      );
    }
  }

  return res.json({ received: true });
});
