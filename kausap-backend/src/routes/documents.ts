import { Router, Request, Response, NextFunction } from "express";
import multer from "multer";
import type { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { getEmbeddings } from "../lib/ai.js";
import { chunkText } from "../lib/chunk.js";
import { extractText, isSupportedFile, SUPPORTED_EXTENSIONS } from "../lib/extract.js";
import { importWebsite } from "../lib/crawl.js";
import { fetchSheetText } from "../lib/sheet.js";
import { requireAuth, AuthRequest } from "../middleware/auth.js";
import { documentUploadLimiter } from "../middleware/rateLimiter.js";
import { PLAN_CONFIG, getActiveWorkspacePlan } from "../lib/limits.js";
import { idempotent } from "../middleware/idempotency.js";

// A single upload chunks into ~800-char pieces; without a ceiling, a
// maximum-size 10MB file could trigger 10,000+ sequential embedding API
// calls in one request, which both burns API cost and virtually guarantees
// a proxy/gateway timeout before the response is ever sent.
const MAX_CHUNKS_PER_UPLOAD = 500;

// Interactive transactions default to a 5s timeout; up to 500 inserts need more.
const TX_OPTIONS = { timeout: 60_000 };

/** An error whose message is safe and useful to show the user. */
class InputError extends Error {
  constructor(
    message: string,
    public status = 400,
    public code?: string,
  ) {
    super(message);
  }
}

const upload = multer({
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
  fileFilter: (_req, file, cb) => {
    if (isSupportedFile(file.originalname)) {
      cb(null, true);
    } else {
      cb(new InputError(`Unsupported file type. Use ${SUPPORTED_EXTENSIONS.map((e) => "." + e).join(", ")}.`));
    }
  },
});

// Multer errors (wrong type, too big) become JSON the dashboard can show.
const uploadFile = (req: Request, res: Response, next: NextFunction) =>
  upload.single("file")(req, res, (err: unknown) => {
    if (!err) return next();
    const message =
      err instanceof multer.MulterError
        ? err.code === "LIMIT_FILE_SIZE"
          ? "That file is larger than 10MB."
          : err.message
        : (err as Error).message;
    res.status(400).json({ error: message });
  });

export const documentRouter = Router();

// Inserts pre-embedded chunks in one SQL statement; callers run it inside a transaction.
async function insertChunks(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  documentId: string,
  chunks: string[],
  vectors: number[][],
) {
  if (chunks.length === 0) return;
  const vectorStrings = vectors.map((v) => `[${v.join(",")}]`);
  await tx.$executeRaw`
    INSERT INTO "DocumentChunk" ("id", "workspaceId", "documentId", "content", "embedding", "createdAt")
    SELECT gen_random_uuid(), ${workspaceId}, ${documentId}, t.content, t.embedding::vector, NOW()
    FROM unnest(${chunks}::text[], ${vectorStrings}::text[]) AS t(content, embedding);
  `;
}

async function assertRoomForDocument(workspaceId: string) {
  const { plan } = await getActiveWorkspacePlan(workspaceId);
  const { maxDocuments, name: planName } = PLAN_CONFIG[plan];

  if ((await prisma.document.count({ where: { workspaceId } })) >= maxDocuments) {
    throw new InputError(
      `You've reached the ${maxDocuments}-document limit for the ${planName} plan. Delete a document or upgrade to add more.`,
      403,
      "DOCUMENT_LIMIT_REACHED",
    );
  }
  return { maxDocuments, planName };
}

function chunksFor(text: string): string[] {
  const chunks = chunkText(text);
  if (chunks.length === 0) throw new InputError("There is no usable text in that source.");
  if (chunks.length > MAX_CHUNKS_PER_UPLOAD) {
    throw new InputError(
      `This source is too large to process (${chunks.length} chunks, limit ${MAX_CHUNKS_PER_UPLOAD}). Split it into smaller parts.`,
      400,
      "DOCUMENT_TOO_LARGE",
    );
  }
  return chunks;
}

type DocumentData = Omit<Prisma.DocumentUncheckedCreateInput, "workspaceId" | "content">;

/** Chunks and embeds first, then locks workspace row to enforce cap atomically. */
async function createDocument(
  workspaceId: string,
  text: string,
  data: DocumentData,
  limit: { maxDocuments: number; planName: string },
) {
  const chunks = chunksFor(text);
  const vectors = await getEmbeddings(chunks);

  const doc = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Workspace" WHERE "id" = ${workspaceId} FOR UPDATE`;
    if ((await tx.document.count({ where: { workspaceId } })) >= limit.maxDocuments) {
      throw new InputError(
        `You've reached the ${limit.maxDocuments}-document limit for the ${limit.planName} plan. Delete a document or upgrade to add more.`,
        403,
        "DOCUMENT_LIMIT_REACHED",
      );
    }
    const created = await tx.document.create({ data: { ...data, workspaceId, content: text } });
    await insertChunks(tx, workspaceId, created.id, chunks, vectors);
    return created;
  }, TX_OPTIONS);

  return { doc, chunksIndexed: chunks.length };
}

/** Replaces a document's text and chunks in one transaction (old chunks survive a failure). */
async function replaceDocument(
  workspaceId: string,
  id: string,
  text: string,
  data: Prisma.DocumentUncheckedUpdateInput,
) {
  const chunks = chunksFor(text);
  const vectors = await getEmbeddings(chunks);

  await prisma.$transaction(async (tx) => {
    await tx.document.update({ where: { id }, data: { ...data, content: text } });
    await tx.documentChunk.deleteMany({ where: { documentId: id } });
    await insertChunks(tx, workspaceId, id, chunks, vectors);
  }, TX_OPTIONS);

  return chunks.length;
}

// Sends InputError messages as-is; everything else is logged and hidden.
function fail(res: Response, error: unknown, label: string, fallback: string) {
  if (error instanceof InputError) {
    return res.status(error.status).json({ error: error.message, code: error.code });
  }
  console.error(`${label}:`, error);
  return res.status(500).json({ error: fallback });
}

// Network/parse failures while reading a user-supplied link: the message
// ("HTTP 404", "That address is not allowed.") is meant for the user.
async function fromLink<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (err) {
    throw new InputError(`Could not import that link: ${(err as Error).message}`);
  }
}

const byteLength = (text: string) => Buffer.byteLength(text, "utf-8");

function labelFor(rawUrl: string): string {
  const url = new URL(rawUrl);
  return url.hostname + (url.pathname !== "/" ? url.pathname : "");
}

// 1. Upload a file (text, CSV, Word, PDF or image) & embed it
documentRouter.post(
  "/upload",
  requireAuth,
  idempotent,
  documentUploadLimiter,
  uploadFile,
  async (req: AuthRequest, res: Response): Promise<any> => {
    try {
      const file = req.file;
      const workspaceId = req.user!.workspaceId;

      if (!file) return res.status(400).json({ error: "No file provided" });

      const limit = await assertRoomForDocument(workspaceId);

      let text: string;
      try {
        text = await extractText(file);
      } catch (err) {
        throw new InputError((err as Error).message);
      }

      const { doc, chunksIndexed } = await createDocument(
        workspaceId,
        text,
        {
          fileName: file.originalname,
          fileType: file.originalname.split(".").pop()?.toLowerCase() || "txt",
          fileSize: file.size,
        },
        limit,
      );

      return res
        .status(201)
        .json({ success: true, documentId: doc.id, fileName: doc.fileName, chunksIndexed });
    } catch (error) {
      return fail(res, error, "Document Upload Error", "Failed to process document");
    }
  },
);

// 1b. Import a web page (or a whole small site) from a URL
documentRouter.post(
  "/url",
  requireAuth,
  idempotent,
  documentUploadLimiter,
  async (req: AuthRequest, res: Response): Promise<any> => {
    try {
      const workspaceId = req.user!.workspaceId;
      const { url, crawl } = req.body;
      if (typeof url !== "string" || !url.trim()) throw new InputError("A URL is required.");

      const limit = await assertRoomForDocument(workspaceId);

      const { text } = await fromLink(() => importWebsite(url.trim(), { crawl: crawl === true }));

      const { doc, chunksIndexed } = await createDocument(
        workspaceId,
        text,
        {
          fileName: labelFor(url.trim()),
          fileType: "url",
          fileSize: byteLength(text),
          sourceType: "URL",
          sourceUrl: url.trim(),
          sourceCrawl: crawl === true,
          lastSyncedAt: new Date(),
        },
        limit,
      );

      return res
        .status(201)
        .json({ success: true, documentId: doc.id, fileName: doc.fileName, chunksIndexed });
    } catch (error) {
      return fail(res, error, "Document URL Import Error", "Failed to import the page");
    }
  },
);

// 1c. Import a Google Sheet or CSV link
documentRouter.post(
  "/sheet",
  requireAuth,
  idempotent,
  documentUploadLimiter,
  async (req: AuthRequest, res: Response): Promise<any> => {
    try {
      const workspaceId = req.user!.workspaceId;
      const { url } = req.body;
      if (typeof url !== "string" || !url.trim()) throw new InputError("A sheet link is required.");

      const limit = await assertRoomForDocument(workspaceId);

      const text = await fromLink(() => fetchSheetText(url.trim()));

      const { doc, chunksIndexed } = await createDocument(
        workspaceId,
        text,
        {
          fileName: new URL(url.trim()).hostname === "docs.google.com" ? "Google Sheet" : labelFor(url.trim()),
          fileType: "sheet",
          fileSize: byteLength(text),
          sourceType: "SHEET",
          sourceUrl: url.trim(),
          lastSyncedAt: new Date(),
        },
        limit,
      );

      return res
        .status(201)
        .json({ success: true, documentId: doc.id, fileName: doc.fileName, chunksIndexed });
    } catch (error) {
      return fail(res, error, "Document Sheet Import Error", "Failed to import the sheet");
    }
  },
);

// 1d. Fetch a URL/Sheet document again and re-index it
documentRouter.post(
  "/:id/resync",
  requireAuth,
  idempotent,
  documentUploadLimiter,
  async (req: AuthRequest, res: Response): Promise<any> => {
    try {
      const { id } = req.params as { id: string };
      const workspaceId = req.user!.workspaceId;

      const doc = await prisma.document.findFirst({ where: { id, workspaceId } });
      if (!doc) throw new InputError("Document not found", 404);
      if (doc.sourceType === "FILE" || !doc.sourceUrl) {
        throw new InputError("Only website and Google Sheet sources can be re-synced.");
      }

      const sourceUrl = doc.sourceUrl;
      const text =
        doc.sourceType === "SHEET"
          ? await fromLink(() => fetchSheetText(sourceUrl))
          : (await fromLink(() => importWebsite(sourceUrl, { crawl: doc.sourceCrawl }))).text;

      const lastSyncedAt = new Date();
      const chunksIndexed = await replaceDocument(workspaceId, id, text, {
        fileSize: byteLength(text),
        lastSyncedAt,
      });

      return res.json({ success: true, documentId: id, chunksIndexed, lastSyncedAt });
    } catch (error) {
      return fail(res, error, "Document Resync Error", "Failed to re-sync the source");
    }
  },
);

// 2. List workspace documents
documentRouter.get("/", requireAuth, async (req: AuthRequest, res: Response): Promise<any> => {
  try {
    const workspaceId = req.user?.workspaceId;

    const docs = await prisma.document.findMany({
      where: { workspaceId },
      select: {
        id: true,
        fileName: true,
        fileType: true,
        fileSize: true,
        sourceType: true,
        sourceUrl: true,
        lastSyncedAt: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
    });

    return res.json(docs);
  } catch (error) {
    console.error("Fetch Docs Error:", error);
    return res.status(500).json({ error: "Failed to fetch documents" });
  }
});

// 3. Get single document content (Combined chunks for editing)
documentRouter.get("/:id", requireAuth, async (req: AuthRequest, res: Response): Promise<any> => {
  try {
    const { id } = req.params as { id: string };
    const workspaceId = req.user?.workspaceId;

    if (!workspaceId) {
      return res.status(401).json({ error: "Missing workspace context" });
    }

    const doc = await prisma.document.findFirst({
      where: { id, workspaceId },
      include: {
        chunks: {
          orderBy: { createdAt: "asc" },
          select: { content: true },
        },
      },
    });

    if (!doc) {
      return res.status(404).json({ error: "Document not found" });
    }

    // Older documents have no stored original; their chunks overlap, so the
    // joined text repeats ~100 chars per boundary until the doc is saved again.
    const fullContent = doc.content ?? doc.chunks.map((c) => c.content).join("\n\n");

    return res.json({
      id: doc.id,
      fileName: doc.fileName,
      fileType: doc.fileType,
      fileSize: doc.fileSize,
      sourceType: doc.sourceType,
      createdAt: doc.createdAt,
      content: fullContent,
    });
  } catch (error) {
    console.error("Fetch Single Doc Error:", error);
    return res.status(500).json({ error: "Failed to fetch document content" });
  }
});

// 4. Update and re-index document content
documentRouter.put(
  "/:id",
  requireAuth,
  documentUploadLimiter,
  async (req: AuthRequest, res: Response): Promise<any> => {
    try {
      const { id } = req.params as { id: string };
      const { fileName, content } = req.body;
      const workspaceId = req.user!.workspaceId;

      if (!content || typeof content !== "string" || !content.trim()) {
        throw new InputError("Content cannot be empty");
      }

      const existingDoc = await prisma.document.findFirst({ where: { id, workspaceId } });
      if (!existingDoc) throw new InputError("Document not found", 404);

      const updatedFileName = fileName?.trim() || existingDoc.fileName;

      const chunksIndexed = await replaceDocument(workspaceId, id, content, {
        fileName: updatedFileName,
        // Imported sources keep their type; only uploaded files follow the name's extension.
        ...(existingDoc.sourceType === "FILE" && {
          fileType: updatedFileName.split(".").pop() || existingDoc.fileType,
        }),
        fileSize: byteLength(content),
      });

      return res.json({ success: true, documentId: id, fileName: updatedFileName, chunksIndexed });
    } catch (error) {
      return fail(res, error, "Update Doc Error", "Failed to update and re-index document");
    }
  },
);

// 5. Delete document and cascade chunks
documentRouter.delete(
  "/:id",
  requireAuth,
  async (req: AuthRequest, res: Response): Promise<any> => {
    try {
      const { id } = req.params as { id: string };
      const workspaceId = req.user?.workspaceId;

      await prisma.document.deleteMany({
        where: { id, workspaceId },
      });

      return res.json({ success: true });
    } catch (error) {
      console.error("Delete Doc Error:", error);
      return res.status(500).json({ error: "Failed to delete document" });
    }
  },
);
