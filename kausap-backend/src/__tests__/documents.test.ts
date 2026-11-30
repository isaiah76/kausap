import { describe, it, expect, vi, beforeEach, beforeAll, afterAll } from "vitest";
import express from "express";
import type { Server } from "http";

vi.hoisted(() => {
  process.env.JWT_SECRET = "test-secret";
});

const prisma = vi.hoisted(() => {
  const p: any = {
    document: { count: vi.fn(), create: vi.fn(), update: vi.fn(), findFirst: vi.fn() },
    documentChunk: { deleteMany: vi.fn() },
    $executeRaw: vi.fn(),
    $queryRaw: vi.fn(),
  };
  p.$transaction = vi.fn(async (fn: any) => fn(p));
  return p;
});
const libs = vi.hoisted(() => ({
  getEmbeddings: vi.fn(),
  extractText: vi.fn(),
  importWebsite: vi.fn(),
  fetchSheetText: vi.fn(),
}));

vi.mock("../lib/prisma.js", () => ({ prisma }));
vi.mock("../lib/ai.js", () => ({ getEmbeddings: libs.getEmbeddings }));
vi.mock("../lib/crawl.js", () => ({ importWebsite: libs.importWebsite }));
vi.mock("../lib/sheet.js", () => ({ fetchSheetText: libs.fetchSheetText }));
vi.mock("../lib/extract.js", async () => {
  const real = await vi.importActual<typeof import("../lib/extract.js")>("../lib/extract.js");
  return { ...real, extractText: libs.extractText };
});
vi.mock("../lib/limits.js", () => ({
  PLAN_CONFIG: { STARTER: { maxDocuments: 5, name: "Free" } },
  getActiveWorkspacePlan: async () => ({ plan: "STARTER" }),
}));
vi.mock("../middleware/rateLimiter.js", () => ({
  documentUploadLimiter: (_q: any, _s: any, n: any) => n(),
}));
vi.mock("../middleware/auth.js", () => ({
  requireAuth: (req: any, _s: any, next: any) => {
    req.user = { userId: "u1", workspaceId: "w1", role: "OWNER" };
    next();
  },
}));

import { documentRouter } from "../routes/documents.js";

let server: Server;
let base: string;
beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use("/documents", documentRouter);
  await new Promise<void>((r) => (server = app.listen(0, r)));
  base = `http://127.0.0.1:${(server.address() as any).port}/documents`;
});
afterAll(() => server.close());

const LONG_TEXT = "Store hours are Monday to Saturday, 6am to 6pm. ".repeat(10);

beforeEach(() => {
  vi.clearAllMocks();
  prisma.$transaction.mockImplementation(async (fn: any) => fn(prisma));
  prisma.document.count.mockResolvedValue(0);
  prisma.document.create.mockImplementation(async ({ data }: any) => ({ id: "d1", ...data }));
  libs.getEmbeddings.mockImplementation(async (chunks: string[]) => chunks.map(() => [0.1, 0.2]));
});

const json = (path: string, body: object) =>
  fetch(base + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

const upload = (name: string, content = "x") => {
  const form = new FormData();
  form.append("file", new Blob([content]), name);
  return fetch(base + "/upload", { method: "POST", body: form });
};

describe("upload", () => {
  it("stores the extracted text and indexes it", async () => {
    libs.extractText.mockResolvedValue(LONG_TEXT);
    const res = await upload("hours.pdf");
    expect(res.status).toBe(201);
    expect((await res.json()).chunksIndexed).toBeGreaterThan(0);
    expect(prisma.document.create.mock.calls[0][0].data).toMatchObject({
      workspaceId: "w1",
      fileName: "hours.pdf",
      fileType: "pdf",
      content: LONG_TEXT,
    });
    expect(prisma.$executeRaw).toHaveBeenCalled();
  });

  it("rejects an unsupported type with a readable JSON error", async () => {
    const res = await upload("run.exe");
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/Unsupported file type/);
    expect(prisma.document.create).not.toHaveBeenCalled();
  });

  it("reports unreadable files without creating a document", async () => {
    libs.extractText.mockRejectedValue(new Error("That file's contents do not match its extension."));
    const res = await upload("fake.pdf");
    expect(res.status).toBe(400);
    expect(prisma.document.create).not.toHaveBeenCalled();
  });

  it("blocks uploads at the plan's document limit", async () => {
    prisma.document.count.mockResolvedValue(5);
    const res = await upload("a.txt");
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("DOCUMENT_LIMIT_REACHED");
  });

  it("bulk-inserts all chunks in one query and re-checks cap inside the locked transaction", async () => {
    const multiChunkText = "Store policy item and shipping schedule details. ".repeat(40);
    libs.extractText.mockResolvedValue(multiChunkText);
    const okRes = await upload("many.txt");
    expect(okRes.status).toBe(201);
    expect((await okRes.json()).chunksIndexed).toBeGreaterThan(1);
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);

    prisma.document.create.mockClear();
    prisma.document.count.mockResolvedValueOnce(4).mockResolvedValueOnce(5);
    const raceRes = await upload("race.txt");
    expect(raceRes.status).toBe(403);
    expect((await raceRes.json()).code).toBe("DOCUMENT_LIMIT_REACHED");
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(2);
    expect(prisma.document.create).not.toHaveBeenCalled();
  });
});

describe("website and sheet imports", () => {
  it("creates a URL document and remembers the crawl choice", async () => {
    libs.importWebsite.mockResolvedValue({ text: LONG_TEXT, pages: 3 });
    const res = await json("/url", { url: "https://shop.com/menu", crawl: true });
    expect(res.status).toBe(201);
    expect(libs.importWebsite).toHaveBeenCalledWith("https://shop.com/menu", { crawl: true });
    expect(prisma.document.create.mock.calls[0][0].data).toMatchObject({
      fileName: "shop.com/menu",
      sourceType: "URL",
      sourceUrl: "https://shop.com/menu",
      sourceCrawl: true,
    });
  });

  it("explains why a link could not be read", async () => {
    libs.importWebsite.mockRejectedValue(new Error("That address is not allowed."));
    const res = await json("/url", { url: "http://169.254.169.254/" });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Could not import that link: That address is not allowed.");
    expect(prisma.document.create).not.toHaveBeenCalled();
  });

  it("requires a URL", async () => {
    expect((await json("/url", {})).status).toBe(400);
    expect((await json("/sheet", { url: 5 })).status).toBe(400);
  });

  it("creates a sheet document", async () => {
    libs.fetchSheetText.mockResolvedValue(LONG_TEXT);
    const res = await json("/sheet", { url: "https://docs.google.com/spreadsheets/d/abc/edit" });
    expect(res.status).toBe(201);
    expect(prisma.document.create.mock.calls[0][0].data).toMatchObject({
      fileName: "Google Sheet",
      sourceType: "SHEET",
    });
  });
});

describe("resync", () => {
  it("refuses uploaded files and unknown documents", async () => {
    prisma.document.findFirst.mockResolvedValueOnce({ id: "d1", sourceType: "FILE", sourceUrl: null });
    expect((await json("/d1/resync", {})).status).toBe(400);
    prisma.document.findFirst.mockResolvedValueOnce(null);
    expect((await json("/nope/resync", {})).status).toBe(404);
  });

  it("re-fetches a site with its saved crawl setting and replaces the chunks", async () => {
    prisma.document.findFirst.mockResolvedValue({
      id: "d1",
      sourceType: "URL",
      sourceUrl: "https://shop.com/",
      sourceCrawl: true,
    });
    libs.importWebsite.mockResolvedValue({ text: LONG_TEXT, pages: 2 });
    const res = await json("/d1/resync", {});
    expect(res.status).toBe(200);
    expect(libs.importWebsite).toHaveBeenCalledWith("https://shop.com/", { crawl: true });
    expect(prisma.documentChunk.deleteMany).toHaveBeenCalledWith({ where: { documentId: "d1" } });
    expect(prisma.document.update.mock.calls[0][0].data.lastSyncedAt).toBeInstanceOf(Date);
  });

  it("keeps the old chunks when the source cannot be fetched", async () => {
    prisma.document.findFirst.mockResolvedValue({ id: "d1", sourceType: "SHEET", sourceUrl: "https://x.co/s" });
    libs.fetchSheetText.mockRejectedValue(new Error('Share it as "Anyone with the link"'));
    const res = await json("/d1/resync", {});
    expect(res.status).toBe(400);
    expect(prisma.documentChunk.deleteMany).not.toHaveBeenCalled();
  });
});
