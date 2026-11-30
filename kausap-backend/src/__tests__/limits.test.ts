import { describe, it, expect, vi, beforeEach } from "vitest";

const prisma = vi.hoisted(() => ({
  workspace: { findUnique: vi.fn(), update: vi.fn() },
  $queryRaw: vi.fn(),
}));
vi.mock("../lib/prisma.js", () => ({ prisma }));

import { consumeAiMessage } from "../lib/limits.js";

const workspace = (over: object = {}) => ({
  id: "w1",
  plan: "STARTER",
  proExpiresAt: null,
  cycleStartDate: new Date(),
  messagesUsed: 0,
  ...over,
});

beforeEach(() => vi.resetAllMocks());

describe("consumeAiMessage", () => {
  it("blocks when the atomic increment matches no row (limit reached)", async () => {
    prisma.workspace.findUnique.mockResolvedValue(workspace({ messagesUsed: 100 }));
    prisma.$queryRaw.mockResolvedValue([]);
    expect(await consumeAiMessage("w1")).toMatchObject({ allowed: false, remaining: 0 });
  });

  it("allows and reports remaining quota", async () => {
    prisma.workspace.findUnique.mockResolvedValue(workspace());
    prisma.$queryRaw.mockResolvedValue([{ messagesUsed: 1 }]);
    expect(await consumeAiMessage("w1")).toMatchObject({ allowed: true, remaining: 99 });
  });

  it("downgrades an expired PRO workspace before checking the limit", async () => {
    prisma.workspace.findUnique.mockResolvedValue(
      workspace({ plan: "PRO", proExpiresAt: new Date(Date.now() - 1000) }),
    );
    prisma.workspace.update.mockResolvedValue(workspace());
    prisma.$queryRaw.mockResolvedValue([{ messagesUsed: 1 }]);
    const result = await consumeAiMessage("w1");
    expect(result.plan).toBe("STARTER");
    expect(prisma.workspace.update.mock.calls[0][0].data).toMatchObject({ plan: "STARTER" });
  });
});
