import { describe, it, expect, vi, beforeEach, beforeAll, afterAll } from "vitest";
import express from "express";
import jwt from "jsonwebtoken";
import type { Server } from "http";

vi.hoisted(() => {
  process.env.JWT_SECRET = "test-secret";
  process.env.ALLOWED_ORIGINS = "https://app.example.com";
});

const prisma = vi.hoisted(() => ({ user: { findUnique: vi.fn() } }));
vi.mock("../lib/prisma.js", () => ({ prisma }));

import { requireAuth } from "../middleware/auth.js";
import { readCookie } from "../lib/session.js";

const signed = (over: object = {}) =>
  jwt.sign({ userId: "u1", workspaceId: "w1", tv: 0, ...over }, "test-secret");

let server: Server;
let base: string;
beforeAll(async () => {
  const app = express();
  app.all("/protected", requireAuth, (req: any, res) => res.json({ user: req.user }));
  await new Promise<void>((r) => (server = app.listen(0, r)));
  base = `http://127.0.0.1:${(server.address() as any).port}/protected`;
});
afterAll(() => server.close());
beforeEach(() => {
  vi.resetAllMocks();
  prisma.user.findUnique.mockResolvedValue({ workspaceId: "w1", role: "OWNER", tokenVersion: 0 });
});

const call = (headers: Record<string, string>, method = "GET") => fetch(base, { method, headers });

describe("requireAuth with the session cookie", () => {
  it("accepts a valid session cookie", async () => {
    const res = await call({ cookie: `other=1; kausap_session=${signed()}` });
    expect(res.status).toBe(200);
  });

  it("still accepts a Bearer token (older sessions, API clients)", async () => {
    expect((await call({ authorization: `Bearer ${signed()}` })).status).toBe(200);
  });

  it("rejects a cookie from another origin on state-changing requests", async () => {
    const cookie = `kausap_session=${signed()}`;
    expect((await call({ cookie, origin: "https://evil.example" }, "POST")).status).toBe(403);
    expect((await call({ cookie, origin: "https://app.example.com" }, "POST")).status).toBe(200);
    expect((await call({ cookie, origin: "https://evil.example" }, "GET")).status).toBe(200);
  });

  it("does not apply the origin check to Bearer requests", async () => {
    const res = await call({ authorization: `Bearer ${signed()}`, origin: "https://evil.example" }, "POST");
    expect(res.status).toBe(200);
  });

  it("rejects a revoked session (tokenVersion moved on) and a missing one", async () => {
    prisma.user.findUnique.mockResolvedValue({ workspaceId: "w1", role: "OWNER", tokenVersion: 1 });
    expect((await call({ cookie: `kausap_session=${signed()}` })).status).toBe(401);
    expect((await call({})).status).toBe(401);
  });
});

describe("readCookie", () => {
  it("finds a cookie by exact name", () => {
    expect(readCookie("a=1; kausap_session=abc%3D; b=2", "kausap_session")).toBe("abc=");
    expect(readCookie("xkausap_session=bad", "kausap_session")).toBeNull();
    expect(readCookie(undefined, "kausap_session")).toBeNull();
  });
});
