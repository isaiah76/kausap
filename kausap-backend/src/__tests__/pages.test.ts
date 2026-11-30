import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";
import express from "express";
import type { Server } from "http";

const mocks = vi.hoisted(() => ({
  getActiveWorkspacePlan: vi.fn(),
  connectedPageFindUnique: vi.fn(),
  verifyPageToken: vi.fn(),
  subscribePage: vi.fn(),
  savePage: vi.fn(),
}));

vi.mock("../lib/prisma.js", () => ({
  prisma: {
    connectedPage: {
      findUnique: mocks.connectedPageFindUnique,
    },
  },
}));

vi.mock("../lib/limits.js", () => ({
  PLAN_CONFIG: {
    STARTER: { allowSocialConnections: false },
    PRO: { allowSocialConnections: true },
  },
  getActiveWorkspacePlan: mocks.getActiveWorkspacePlan,
}));

vi.mock("../lib/meta.js", () => ({
  exchangeForLongLivedToken: vi.fn(),
  isTokenForThisApp: vi.fn(),
  verifyPageToken: mocks.verifyPageToken,
  subscribePage: mocks.subscribePage,
  savePage: mocks.savePage,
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

import { pageRouter } from "../routes/pages.js";

let server: Server;
let base: string;

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use("/pages", pageRouter);
  await new Promise<void>((r) => (server = app.listen(0, r)));
  base = `http://127.0.0.1:${(server.address() as any).port}/pages`;
});

afterAll(() => server.close());
beforeEach(() => vi.resetAllMocks());

describe("POST /pages/connect", () => {
  const body = JSON.stringify({ pageId: "p1", pageName: "Shop", accessToken: "tok" });
  const headers = { "Content-Type": "application/json" };

  it("rejects an expired PRO workspace downgraded by getActiveWorkspacePlan", async () => {
    mocks.getActiveWorkspacePlan.mockResolvedValue({ plan: "STARTER", isPro: false });

    const res = await fetch(`${base}/connect`, { method: "POST", headers, body });
    const data = await res.json();

    expect(res.status).toBe(403);
    expect(data.code).toBe("UPGRADE_REQUIRED");
    expect(mocks.getActiveWorkspacePlan).toHaveBeenCalledWith("w1");
    expect(mocks.savePage).not.toHaveBeenCalled();
  });

  it("allows an active PRO workspace to connect a page", async () => {
    mocks.getActiveWorkspacePlan.mockResolvedValue({ plan: "PRO", isPro: true });
    mocks.connectedPageFindUnique.mockResolvedValue(null);
    mocks.verifyPageToken.mockResolvedValue(true);
    mocks.subscribePage.mockResolvedValue(true);
    mocks.savePage.mockResolvedValue({ id: "cp1", pageId: "p1", pageName: "Shop" });

    const res = await fetch(`${base}/connect`, { method: "POST", headers, body });
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.success).toBe(true);
    expect(mocks.savePage).toHaveBeenCalledTimes(1);
  });
});
