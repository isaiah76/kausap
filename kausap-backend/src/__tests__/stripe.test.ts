import { describe, it, expect, vi, beforeEach } from "vitest";

const prisma = vi.hoisted(() => {
  const p: any = {
    workspace: { findUnique: vi.fn(), update: vi.fn() },
    processedPayment: { create: vi.fn() },
    $queryRaw: vi.fn(),
  };
  p.$transaction = vi.fn(async (fn: any) => fn(p));
  return p;
});
vi.mock("../lib/prisma.js", () => ({ prisma }));

import { stripe, applyProPayment, checkRefundEligibility } from "../lib/stripe.js";

beforeEach(() => {
  vi.resetAllMocks();
  prisma.$transaction.mockImplementation(async (fn: any) => fn(prisma));
});

describe("applyProPayment", () => {
  it("adds 30 days and resets cycleStartDate once, then ignores a replay of the same payment", async () => {
    prisma.$queryRaw.mockResolvedValue([{ proExpiresAt: null }]);
    expect(await applyProPayment("w1", "pi_1")).toBe(true);
    const { data } = prisma.workspace.update.mock.calls[0][0];
    expect(data.messagesUsed).toBe(0);
    expect(data.cycleStartDate).toBeInstanceOf(Date);

    prisma.processedPayment.create.mockRejectedValue({ code: "P2002" });
    expect(await applyProPayment("w1", "pi_1")).toBe(false);
  });

  it("still rejects a replay of an older payment after a newer one", async () => {
    prisma.$queryRaw.mockResolvedValue([{ proExpiresAt: new Date(Date.now() + 1e9) }]);
    prisma.processedPayment.create.mockRejectedValue({ code: "P2002" });
    expect(await applyProPayment("w1", "pi_old")).toBe(false);
  });

  it("stacks onto an unexpired period inside the transaction", async () => {
    const expiry = new Date(Date.now() + 10 * 86400000);
    prisma.$queryRaw.mockResolvedValue([{ proExpiresAt: expiry }]);
    await applyProPayment("w1", "pi_2");
    const { data } = prisma.workspace.update.mock.calls[0][0];
    expect(data.proExpiresAt.getTime()).toBe(expiry.getTime() + 30 * 86400000);
  });

  it("does nothing for a missing workspace and rethrows real errors", async () => {
    prisma.$queryRaw.mockResolvedValue([]);
    expect(await applyProPayment("gone", "pi_3")).toBe(false);

    prisma.$queryRaw.mockResolvedValue([{ proExpiresAt: null }]);
    prisma.processedPayment.create.mockRejectedValue(new Error("db down"));
    await expect(applyProPayment("w1", "pi_4")).rejects.toThrow("db down");
  });
});

describe("checkRefundEligibility", () => {
  it("rejects after the 7-day window", async () => {
    prisma.workspace.findUnique.mockResolvedValue({
      plan: "PRO",
      lastPaymentId: "pi_1",
      lastPaymentDate: new Date(Date.now() - 8 * 86400000),
      messagesUsed: 0,
    });
    expect((await checkRefundEligibility("w1")).eligible).toBe(false);
  });
});

describe("stripe client", () => {
  it("throws when STRIPE_SECRET_KEY is unset on access", () => {
    const prev = process.env.STRIPE_SECRET_KEY;
    delete process.env.STRIPE_SECRET_KEY;
    try {
      expect(() => stripe.refunds).toThrow("STRIPE_SECRET_KEY is not configured.");
    } finally {
      if (prev !== undefined) process.env.STRIPE_SECRET_KEY = prev;
    }
  });
});
