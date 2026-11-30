import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";
import express from "express";
import type { Server } from "http";

const mocks = vi.hoisted(() => ({
  checkRefundEligibility: vi.fn(),
  refundsCreate: vi.fn(),
  workspaceUpdateMany: vi.fn(),
  workspaceUpdate: vi.fn(),
}));

vi.mock("../lib/prisma.js", () => ({
  prisma: {
    workspace: {
      updateMany: mocks.workspaceUpdateMany,
      update: mocks.workspaceUpdate,
    },
  },
}));

vi.mock("../lib/stripe.js", () => ({
  stripe: {
    refunds: { create: mocks.refundsCreate },
    checkout: { sessions: { create: vi.fn() } },
    webhooks: { constructEvent: vi.fn() },
  },
  checkRefundEligibility: mocks.checkRefundEligibility,
  applyProPayment: vi.fn(),
}));

vi.mock("../lib/limits.js", () => ({
  getActiveWorkspacePlan: vi.fn(),
}));

vi.mock("../middleware/idempotency.js", () => ({
  idempotent: (_req: any, _res: any, next: any) => next(),
}));

vi.mock("../middleware/auth.js", () => ({
  requireAuth: (req: any, _res: any, next: any) => {
    req.user = { userId: "u1", workspaceId: "w1", role: "OWNER" };
    next();
  },
  requireOwner: (_req: any, _res: any, next: any) => next(),
}));

import { billingRouter } from "../routes/billing.js";

let server: Server;
let base: string;

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use("/billing", billingRouter);
  await new Promise<void>((r) => (server = app.listen(0, r)));
  base = `http://127.0.0.1:${(server.address() as any).port}/billing`;
});

afterAll(() => server.close());
beforeEach(() => vi.resetAllMocks());

describe("POST /billing/refund", () => {
  const expiry = new Date("2026-12-30T00:00:00.000Z");

  it("claims the payment atomically and passes a Stripe idempotencyKey", async () => {
    mocks.checkRefundEligibility.mockResolvedValue({
      eligible: true,
      paymentIntentId: "pi_123",
      proExpiresAt: expiry,
    });
    mocks.workspaceUpdateMany.mockResolvedValue({ count: 1 });
    mocks.refundsCreate.mockResolvedValue({ id: "re_1" });

    const res = await fetch(`${base}/refund`, { method: "POST" });
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.refundId).toBe("re_1");
    expect(mocks.workspaceUpdateMany).toHaveBeenCalledWith({
      where: { id: "w1", lastPaymentId: "pi_123" },
      data: { plan: "STARTER", proExpiresAt: null, lastPaymentId: null },
    });
    expect(mocks.refundsCreate).toHaveBeenCalledWith(
      { payment_intent: "pi_123", reason: "requested_by_customer" },
      { idempotencyKey: "refund:pi_123" },
    );
  });

  it("returns 409 if another request already claimed the refund", async () => {
    mocks.checkRefundEligibility.mockResolvedValue({
      eligible: true,
      paymentIntentId: "pi_123",
      proExpiresAt: expiry,
    });
    mocks.workspaceUpdateMany.mockResolvedValue({ count: 0 });

    const res = await fetch(`${base}/refund`, { method: "POST" });
    expect(res.status).toBe(409);
    expect(mocks.refundsCreate).not.toHaveBeenCalled();
  });

  it("restores workspace state if Stripe rejects the refund", async () => {
    mocks.checkRefundEligibility.mockResolvedValue({
      eligible: true,
      paymentIntentId: "pi_123",
      proExpiresAt: expiry,
    });
    mocks.workspaceUpdateMany.mockResolvedValue({ count: 1 });
    mocks.refundsCreate.mockRejectedValue(new Error("stripe error"));
    mocks.workspaceUpdate.mockResolvedValue({});

    const res = await fetch(`${base}/refund`, { method: "POST" });
    expect(res.status).toBe(500);
    expect(mocks.workspaceUpdate).toHaveBeenCalledWith({
      where: { id: "w1" },
      data: { plan: "PRO", proExpiresAt: expiry, lastPaymentId: "pi_123" },
    });
  });
});
