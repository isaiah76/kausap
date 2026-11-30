import { Router, Request, Response, NextFunction } from "express";
import multer from "multer";
import crypto from "crypto";
import path from "path";
import fs from "fs";
import { requireAuth, AuthRequest } from "../middleware/auth.js";
import { prisma } from "../lib/prisma.js";
import { sendMetaMessage } from "../lib/meta.js";
import { decryptSecret } from "../lib/secrets.js";
import { emitToPageAndWorkspace } from "../lib/socket.js";
import { agentReplyLimiter } from "../middleware/rateLimiter.js";
import { idempotent } from "../middleware/idempotency.js";

export const inboxRouter = Router();

export const SESSIONS_PAGE_SIZE = 200;
export const MESSAGES_PAGE_SIZE = 500;

// Cursor from the client: an ISO timestamp. Undefined = first page, null = malformed.
function parseCursor(value: unknown): Date | undefined | null {
  if (value === undefined) return undefined;
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date;
}

const UPLOAD_DIR = path.join(process.cwd(), "uploads", "inbox");
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// The extension comes from this list, never from the client's file name,
// so an upload can't be served back as HTML or SVG.
const IMAGE_EXTENSIONS: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/gif": ".gif",
  "image/webp": ".webp",
};

const imageUpload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (_req, file, cb) => {
      cb(null, `${crypto.randomUUID()}${IMAGE_EXTENSIONS[file.mimetype]}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
  fileFilter: (_req, file, cb) => {
    if (file.mimetype in IMAGE_EXTENSIONS) {
      cb(null, true);
    } else {
      cb(new Error("Only JPG, PNG, GIF or WebP images are supported"));
    }
  },
});

// Multer errors (wrong type, >5MB) become JSON the dashboard can show.
const uploadImage = (req: Request, res: Response, next: NextFunction) =>
  imageUpload.single("image")(req, res, (err: unknown) => {
    if (!err) return next();
    const message =
      err instanceof multer.MulterError
        ? err.code === "LIMIT_FILE_SIZE"
          ? "Image must be 5MB or smaller."
          : err.message
        : (err as Error).message;
    res.status(400).json({ error: message });
  });

// Fetch all conversations for all pages connected to this workspace
inboxRouter.get("/sessions", requireAuth, async (req: AuthRequest, res: Response): Promise<any> => {
  try {
    const workspaceId = req.user?.workspaceId;
    if (!workspaceId) return res.status(401).json({ error: "Unauthorized" });

    // Newest first. ?before=<lastActivity of the last row you have> loads the next page.
    const before = parseCursor(req.query.before);
    if (before === null) return res.status(400).json({ error: "Invalid cursor" });

    const sessions = await prisma.chatSession.findMany({
      where: { workspaceId, ...(before && { lastActivity: { lt: before } }) },
      take: SESSIONS_PAGE_SIZE,
      include: {
        page: { select: { pageName: true, pageId: true, platform: true } },
        messages: { orderBy: { createdAt: "desc" }, take: 1 },
      },
      orderBy: { lastActivity: "desc" },
    });

    return res.json(sessions);
  } catch (error) {
    return res.status(500).json({ error: "Failed to fetch sessions" });
  }
});

inboxRouter.get(
  "/sessions/:sessionId/messages",
  requireAuth,
  async (req: AuthRequest, res: Response): Promise<any> => {
    try {
      const { sessionId } = req.params as { sessionId: string };
      const workspaceId = req.user?.workspaceId;
      if (!workspaceId) return res.status(401).json({ error: "Unauthorized" });

      // Latest page by default; ?before=<createdAt of the oldest message you have> loads older ones.
      const before = parseCursor(req.query.before);
      if (before === null) return res.status(400).json({ error: "Invalid cursor" });

      const session = await prisma.chatSession.findFirst({
        where: { id: sessionId, workspaceId },
        include: {
          page: { omit: { accessToken: true } },
          messages: {
            where: before ? { createdAt: { lt: before } } : undefined,
            orderBy: { createdAt: "desc" },
            take: MESSAGES_PAGE_SIZE,
          },
        },
      });

      if (!session) return res.status(404).json({ error: "Session not found" });
      session.messages.reverse();
      return res.json(session);
    } catch (error) {
      return res.status(500).json({ error: "Failed to fetch messages" });
    }
  },
);

inboxRouter.post(
  "/sessions/:sessionId/takeover",
  requireAuth,
  async (req: AuthRequest, res: Response): Promise<any> => {
    try {
      const { sessionId } = req.params as { sessionId: string };
      const workspaceId = req.user?.workspaceId;
      if (!workspaceId) return res.status(401).json({ error: "Unauthorized" });

      const existing = await prisma.chatSession.findFirst({
        where: { id: sessionId, workspaceId },
        select: { id: true },
      });
      if (!existing) return res.status(404).json({ error: "Session not found" });

      const session = await prisma.chatSession.update({
        where: { id: sessionId },
        data: { status: "HUMAN_HANDOFF" },
        include: { page: true },
      });

      const payload = {
        sessionId,
        pageId: session.page.pageId,
        status: "HUMAN_HANDOFF",
      };

      emitToPageAndWorkspace(session.page.pageId, session.workspaceId, "session_updated", payload);

      return res.json({ success: true, status: "HUMAN_HANDOFF" });
    } catch (error) {
      return res.status(500).json({ error: "Failed to takeover" });
    }
  },
);

inboxRouter.post(
  "/sessions/:sessionId/resume",
  requireAuth,
  async (req: AuthRequest, res: Response): Promise<any> => {
    try {
      const { sessionId } = req.params as { sessionId: string };
      const workspaceId = req.user?.workspaceId;
      if (!workspaceId) return res.status(401).json({ error: "Unauthorized" });

      const existing = await prisma.chatSession.findFirst({
        where: { id: sessionId, workspaceId },
        select: { id: true },
      });
      if (!existing) return res.status(404).json({ error: "Session not found" });

      const session = await prisma.chatSession.update({
        where: { id: sessionId },
        data: { status: "BOT_ACTIVE" },
        include: { page: true },
      });

      const payload = {
        sessionId,
        pageId: session.page.pageId,
        status: "BOT_ACTIVE",
      };

      emitToPageAndWorkspace(session.page.pageId, session.workspaceId, "session_updated", payload);

      return res.json({ success: true, status: "BOT_ACTIVE" });
    } catch (error) {
      return res.status(500).json({ error: "Failed to resume bot" });
    }
  },
);

inboxRouter.post(
  "/sessions/:sessionId/reply",
  requireAuth,
  idempotent, // before multer, so a replay never writes a second image file
  agentReplyLimiter,
  uploadImage,
  async (req: AuthRequest, res: Response): Promise<any> => {
    try {
      const { sessionId } = req.params as { sessionId: string };
      const text = typeof req.body.text === "string" ? req.body.text.trim() : "";
      const workspaceId = req.user?.workspaceId;
      if (!workspaceId) return res.status(401).json({ error: "Unauthorized" });

      if (!text && !req.file) {
        return res.status(400).json({ error: "Text or an image is required" });
      }

      const session = await prisma.chatSession.findFirst({
        where: { id: sessionId, workspaceId },
        include: { page: true },
      });

      if (!session) return res.status(404).json({ error: "Session not found" });

      const imageUrl = req.file
        ? `${req.protocol}://${req.get("host")}/uploads/inbox/${req.file.filename}`
        : undefined;

      await sendMetaMessage({
        pageAccessToken: decryptSecret(session.page.accessToken),
        recipientPsid: session.psid,
        text: text || undefined,
        imageUrl,
      });

      const savedMessage = await prisma.message.create({
        data: {
          sessionId: session.id,
          sender: "HUMAN_AGENT",
          text,
          attachmentUrl: imageUrl || null,
        },
      });

      await prisma.chatSession.update({
        where: { id: session.id },
        data: { lastActivity: new Date() },
      });

      const payload = {
        sessionId: session.id,
        pageId: session.page.pageId,
        message: savedMessage,
      };

      emitToPageAndWorkspace(session.page.pageId, session.workspaceId, "message_received", payload);

      return res.json({ success: true, message: savedMessage });
    } catch (error) {
      return res.status(500).json({ error: "Failed to send reply" });
    }
  },
);

// Delete session and cascade delete all associated messages
inboxRouter.delete(
  "/sessions/:sessionId",
  requireAuth,
  async (req: AuthRequest, res: Response): Promise<any> => {
    try {
      const { sessionId } = req.params as { sessionId: string };
      const workspaceId = req.user?.workspaceId;
      if (!workspaceId) return res.status(401).json({ error: "Unauthorized" });

      const session = await prisma.chatSession.findFirst({
        where: { id: sessionId, workspaceId },
      });

      if (!session) return res.status(404).json({ error: "Session not found" });

      const attachments = await prisma.message.findMany({
        where: { sessionId, attachmentUrl: { contains: "/uploads/inbox/" } },
        select: { attachmentUrl: true },
      });

      await prisma.chatSession.delete({
        where: { id: sessionId },
      });

      for (const { attachmentUrl } of attachments) {
        fs.promises
          .unlink(path.join(UPLOAD_DIR, path.basename(attachmentUrl!.split("?")[0])))
          .catch(() => {});
      }

      return res.json({ success: true });
    } catch (error) {
      console.error("Delete Session Error:", error);
      return res.status(500).json({ error: "Failed to delete conversation" });
    }
  },
);
