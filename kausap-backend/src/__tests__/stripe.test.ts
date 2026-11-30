import { describe, it, expect, vi, beforeEach } from "vitest";

const prisma = vi.hoisted(() => ({
  workspace: { findUnique: vi.fn(), update: vi.fn() },
  processedPayment: { create: vi.fn() },
  $transaction: vi.fn(),
}));
vi.mock("../lib/prisma.js", () => ({ prisma }));
process.env.STRIPE_SECRET_KEY = "sk_test_dummy";

import { applyProPayment, checkRefundEligibility } from "../lib/stripe.js";

beforeEach(() => {
  vi.resetAllMocks();
  prisma.$transaction.mockResolvedValue([]);
});

describe("applyProPayment", () => {
  it("adds 30 days once, then ignores a replay of the same payment", async () => {
    prisma.workspace.findUnique.mockResolvedValue({ id: "w1", proExpiresAt: null });
    expect(await applyProPayment("w1", "pi_1")).toBe(true);

    prisma.$transaction.mockRejectedValue({ code: "P2002" });
    expect(await applyProPayment("w1", "pi_1")).toBe(false);
  });

  it("still rejects a replay of an older payment after a newer one", async () => {
    prisma.workspace.findUnique.mockResolvedValue({ id: "w1", proExpiresAt: new Date(Date.now() + 1e9) });
    prisma.$transaction.mockRejectedValue({ code: "P2002" });
    expect(await applyProPayment("w1", "pi_old")).toBe(false);
  });

  it("stacks onto an unexpired period", async () => {
    const expiry = new Date(Date.now() + 10 * 86400000);
    prisma.workspace.findUnique.mockResolvedValue({ id: "w1", proExpiresAt: expiry });
    await applyProPayment("w1", "pi_2");
    const { data } = prisma.workspace.update.mock.calls[0][0];
    expect(data.proExpiresAt.getTime()).toBe(expiry.getTime() + 30 * 86400000);
  });

  it("does nothing for a missing workspace and rethrows real errors", async () => {
    prisma.workspace.findUnique.mockResolvedValue(null);
    expect(await applyProPayment("gone", "pi_3")).toBe(false);

    prisma.workspace.findUnique.mockResolvedValue({ id: "w1", proExpiresAt: null });
    prisma.$transaction.mockRejectedValue(new Error("db down"));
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
