import { describe, it, expect, vi, beforeEach, beforeAll, afterAll } from "vitest";
import express from "express";
import type { Server } from "http";
import crypto from "crypto";

vi.hoisted(() => {
  process.env.JWT_SECRET = "test-secret";
});

const prisma = vi.hoisted(() => ({
  chatSession: { findMany: vi.fn(), findFirst: vi.fn() },
  message: { findFirst: vi.fn(), create: vi.fn(), findMany: vi.fn() },
}));
const storageMocks = vi.hoisted(() => ({
  saveInboxAttachment: vi.fn(),
  getMetaAttachmentUrl: vi.fn(),
  readInboxAttachment: vi.fn(),
  deleteInboxAttachment: vi.fn(),
}));

vi.mock("../lib/prisma.js", () => ({ prisma }));
vi.mock("../lib/meta.js", () => ({ sendMetaMessage: vi.fn() }));
vi.mock("../lib/socket.js", () => ({ emitToPageAndWorkspace: vi.fn() }));
vi.mock("../middleware/rateLimiter.js", () => ({ agentReplyLimiter: (_q: any, _s: any, n: any) => n() }));
vi.mock("../middleware/auth.js", () => ({
  requireAuth: (req: any, res: any, next: any) => {
    if (req.header("x-unauth")) {
      return res.status(401).json({ error: "Unauthorized" });
    }
    req.user = { userId: "u1", workspaceId: "w1", role: "OWNER" };
    next();
  },
}));
vi.mock("../lib/storage.js", async () => {
  const actual = await vi.importActual<typeof import("../lib/storage.js")>("../lib/storage.js");
  return {
    ...actual,
    saveInboxAttachment: storageMocks.saveInboxAttachment,
    getMetaAttachmentUrl: storageMocks.getMetaAttachmentUrl,
    readInboxAttachment: storageMocks.readInboxAttachment,
    deleteInboxAttachment: storageMocks.deleteInboxAttachment,
  };
});

import { Readable } from "stream";
import { inboxRouter, SESSIONS_PAGE_SIZE, MESSAGES_PAGE_SIZE } from "../routes/inbox.js";
import { signAttachmentToken } from "../lib/storage.js";

let server: Server;
let base: string;
beforeAll(async () => {
  const app = express();
  app.use("/inbox", inboxRouter);
  await new Promise<void>((r) => (server = app.listen(0, r)));
  base = `http://127.0.0.1:${(server.address() as any).port}/inbox`;
});
afterAll(() => server.close());
beforeEach(() => vi.resetAllMocks());

describe("inbox paging", () => {
  it("returns the first page of conversations, newest first", async () => {
    prisma.chatSession.findMany.mockResolvedValue([]);
    await fetch(`${base}/sessions`);
    const args = prisma.chatSession.findMany.mock.calls[0][0];
    expect(args.take).toBe(SESSIONS_PAGE_SIZE);
    expect(args.where).toEqual({ workspaceId: "w1" });
  });

  it("loads older conversations after the cursor", async () => {
    prisma.chatSession.findMany.mockResolvedValue([]);
    const cursor = "2026-01-01T00:00:00.000Z";
    await fetch(`${base}/sessions?before=${cursor}`);
    expect(prisma.chatSession.findMany.mock.calls[0][0].where.lastActivity).toEqual({
      lt: new Date(cursor),
    });
  });

  it("pages older messages and returns them oldest first", async () => {
    prisma.chatSession.findFirst.mockResolvedValue({
      id: "s1",
      messages: [{ id: "m2" }, { id: "m1" }],
    });
    const cursor = "2026-01-01T00:00:00.000Z";
    const res = await fetch(`${base}/sessions/s1/messages?before=${cursor}`);
    const body = await res.json();

    const include = prisma.chatSession.findFirst.mock.calls[0][0].include;
    expect(include.messages.take).toBe(MESSAGES_PAGE_SIZE);
    expect(include.messages.where).toEqual({ createdAt: { lt: new Date(cursor) } });
    expect(body.messages.map((m: any) => m.id)).toEqual(["m1", "m2"]);
  });

  it("rejects a malformed cursor", async () => {
    expect((await fetch(`${base}/sessions?before=nonsense`)).status).toBe(400);
    expect((await fetch(`${base}/sessions/s1/messages?before=nonsense`)).status).toBe(400);
    expect(prisma.chatSession.findMany).not.toHaveBeenCalled();
  });
});

describe("inbox image upload errors", () => {
  it("returns 400 JSON for unsupported MIME types", async () => {
    const form = new FormData();
    form.append("image", new Blob(["hello"], { type: "text/plain" }), "note.txt");

    const res = await fetch(`${base}/sessions/s1/reply`, { method: "POST", body: form });
    expect(res.status).toBe(400);
    expect(res.headers.get("content-type")).toContain("application/json");
    const body = await res.json();
    expect(body.error).toMatch(/JPG, PNG, GIF or WebP/);
  });

  it("returns 400 JSON for images larger than 5MB", async () => {
    const form = new FormData();
    form.append(
      "image",
      new Blob([new Uint8Array(5 * 1024 * 1024 + 1)], { type: "image/png" }),
      "huge.png",
    );

    const res = await fetch(`${base}/sessions/s1/reply`, { method: "POST", body: form });
    expect(res.status).toBe(400);
    expect(res.headers.get("content-type")).toContain("application/json");
    const body = await res.json();
    expect(body.error).toMatch(/5MB/);
  });
});

describe("inbox attachments", () => {
  const filename = `${crypto.randomUUID()}.png`;

  it("rejects invalid filenames with 400", async () => {
    expect((await fetch(`${base}/attachments/bad-name.png`)).status).toBe(400);
  });

  it("enforces auth and workspace ownership for unsigned requests", async () => {
    expect(
      (await fetch(`${base}/attachments/${filename}`, { headers: { "x-unauth": "1" } })).status,
    ).toBe(401);

    prisma.message.findFirst.mockResolvedValue(null);
    expect((await fetch(`${base}/attachments/${filename}`)).status).toBe(404);

    prisma.message.findFirst.mockResolvedValue({ id: "m1" });
    storageMocks.readInboxAttachment.mockResolvedValue({
      stream: Readable.from(Buffer.from("img")),
      contentType: "image/png",
    });
    const ok = await fetch(`${base}/attachments/${filename}`);
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toBe("image/png");
  });

  it("allows valid HMAC signatures without session auth and rejects bad signatures", async () => {
    const { exp, sig } = signAttachmentToken(filename, 300);
    storageMocks.readInboxAttachment.mockResolvedValue({
      stream: Readable.from(Buffer.from("img")),
      contentType: "image/png",
    });

    const ok = await fetch(`${base}/attachments/${filename}?exp=${exp}&sig=${sig}`, {
      headers: { "x-unauth": "1" },
    });
    expect(ok.status).toBe(200);

    const bad = await fetch(`${base}/attachments/${filename}?exp=${exp}&sig=${"0".repeat(64)}`, {
      headers: { "x-unauth": "1" },
    });
    expect(bad.status).toBe(403);
  });
});
