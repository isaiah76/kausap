import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";
import express from "express";
import type { Server } from "http";

vi.hoisted(() => {
  process.env.JWT_SECRET = "test-secret";
});

const prisma = vi.hoisted(() => {
  const p: any = {
    user: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
    },
    workspace: {
      create: vi.fn(),
      findUnique: vi.fn(),
      delete: vi.fn(),
    },
    workspaceInvite: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      delete: vi.fn(),
      deleteMany: vi.fn(),
    },
    connectedPage: { count: vi.fn() },
    document: { count: vi.fn() },
  };
  p.$transaction = vi.fn(async (fn: any) => fn(p));
  return p;
});

const mocks = vi.hoisted(() => ({
  disconnectUserSockets: vi.fn(),
  startSession: vi.fn(),
}));

vi.mock("../lib/prisma.js", () => ({ prisma }));
vi.mock("../lib/socket.js", () => ({ disconnectUserSockets: mocks.disconnectUserSockets }));
vi.mock("../lib/session.js", () => ({
  startSession: mocks.startSession,
  endSession: vi.fn(),
  readCookie: vi.fn(),
  isTrustedOrigin: () => true,
  SESSION_COOKIE: "kausap_session",
}));
vi.mock("../middleware/rateLimiter.js", () => ({
  authLimiter: (_req: any, _res: any, next: any) => next(),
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

import { teamRouter } from "../routes/team.js";

let server: Server;
let base: string;

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use("/team", teamRouter);
  await new Promise<void>((r) => (server = app.listen(0, r)));
  base = `http://127.0.0.1:${(server.address() as any).port}/team`;
});

afterAll(() => server.close());

beforeEach(() => {
  vi.resetAllMocks();
  prisma.$transaction.mockImplementation(async (fn: any) => fn(prisma));
});

const post = (path: string, body: object = {}, method = "POST") =>
  fetch(`${base}${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

describe("team routes", () => {
  it("checks existing members case-insensitively before creating an invite", async () => {
    prisma.user.findFirst.mockResolvedValue({ id: "u2" });
    const dup = await post("/invite", { email: "Member@Example.com" });
    expect(dup.status).toBe(409);
    expect(prisma.user.findFirst).toHaveBeenCalledWith({
      where: { workspaceId: "w1", email: { equals: "member@example.com", mode: "insensitive" } },
    });

    prisma.user.findFirst.mockResolvedValue(null);
    prisma.workspaceInvite.deleteMany.mockResolvedValue({ count: 0 });
    prisma.workspaceInvite.create.mockResolvedValue({});
    const ok = await post("/invite", { email: "new@example.com" });
    expect(ok.status).toBe(201);
    expect((await ok.json()).email).toBe("new@example.com");
  });

  it("rejects unverified users and email mismatches on invite accept", async () => {
    const validInvite = {
      id: "inv1",
      workspaceId: "w2",
      email: "bob@x.co",
      role: "MEMBER",
      expiresAt: new Date(Date.now() + 60_000),
    };
    prisma.workspaceInvite.findUnique.mockResolvedValue(validInvite);
    prisma.user.findUnique.mockResolvedValue({
      id: "u1",
      email: "bob@x.co",
      emailVerifiedAt: null,
    });
    expect((await post("/invite/tok/accept")).status).toBe(403);

    prisma.user.findUnique.mockResolvedValue({
      id: "u1",
      email: "other@x.co",
      emailVerifiedAt: new Date(),
    });
    expect((await post("/invite/tok/accept")).status).toBe(403);
  });

  it("accepts invite, returns full User with facebookId, and deletes only empty Starter workspace", async () => {
    const validInvite = {
      id: "inv1",
      workspaceId: "w_team",
      email: "bob@x.co",
      role: "MEMBER",
      expiresAt: new Date(Date.now() + 60_000),
    };
    prisma.workspaceInvite.findUnique.mockResolvedValue(validInvite);
    prisma.user.findUnique.mockResolvedValue({
      id: "u1",
      name: "Bob",
      email: "bob@x.co",
      workspaceId: "w_old",
      emailVerifiedAt: new Date(),
    });
    prisma.user.update.mockResolvedValue({
      id: "u1",
      name: "Bob",
      email: "bob@x.co",
      workspaceId: "w_team",
      role: "MEMBER",
      facebookId: "fb_bob",
      passwordHash: null,
      emailVerifiedAt: new Date(),
      tokenVersion: 0,
    });
    prisma.user.count.mockResolvedValue(0);
    prisma.connectedPage.count.mockResolvedValue(0);
    prisma.document.count.mockResolvedValue(0);
    prisma.workspace.findUnique.mockResolvedValue({ plan: "STARTER" });
    prisma.workspace.delete.mockResolvedValue({});

    const res = await post("/invite/tok/accept");
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.user).toEqual({
      id: "u1",
      name: "Bob",
      email: "bob@x.co",
      workspaceId: "w_team",
      role: "MEMBER",
      facebookId: "fb_bob",
      hasPassword: false,
      emailVerified: true,
    });
    expect(mocks.startSession).toHaveBeenCalledTimes(1);
    expect(prisma.workspace.delete).toHaveBeenCalledWith({ where: { id: "w_old" } });

    // Preserves old workspace when it holds pages/docs or is PRO.
    prisma.workspace.delete.mockClear();
    prisma.workspace.findUnique.mockResolvedValue({ plan: "PRO" });
    expect((await post("/invite/tok/accept")).status).toBe(200);
    expect(prisma.workspace.delete).not.toHaveBeenCalled();
  });

  it("blocks self-removal and moves removed members to a new workspace + kicks sockets", async () => {
    const selfRes = await fetch(`${base}/members/u1`, { method: "DELETE" });
    expect(selfRes.status).toBe(400);

    prisma.user.findFirst.mockResolvedValue({ id: "u2", name: "Ana", workspaceId: "w1" });
    prisma.workspace.create.mockResolvedValue({ id: "w_new" });
    prisma.user.update.mockResolvedValue({});

    const delRes = await fetch(`${base}/members/u2`, { method: "DELETE" });
    expect(delRes.status).toBe(200);
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: "u2" },
      data: { workspaceId: "w_new", role: "OWNER" },
    });
    expect(mocks.disconnectUserSockets).toHaveBeenCalledWith("u2");
  });
});
