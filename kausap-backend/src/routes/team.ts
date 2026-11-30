import { Router, Request, Response } from "express";
import crypto from "crypto";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireOwner, AuthRequest } from "../middleware/auth.js";
import { EMAIL_REGEX, normalizeEmail } from "../lib/email.js";
import { disconnectUserSockets } from "../lib/socket.js";
import { authLimiter } from "../middleware/rateLimiter.js";
import { startSession } from "../lib/session.js";
import { idempotent } from "../middleware/idempotency.js";

export const teamRouter = Router();

const FRONTEND_URL = process.env.FRONTEND_URL || "http://localhost:5173";
const INVITE_EXPIRY_DAYS = 7;

// 1. List current team members
teamRouter.get(
  "/members",
  requireAuth,
  async (req: AuthRequest, res: Response): Promise<any> => {
    try {
      const members = await prisma.user.findMany({
        where: { workspaceId: req.user!.workspaceId },
        select: { id: true, name: true, email: true, role: true, createdAt: true },
        orderBy: { createdAt: "asc" },
      });
      return res.json(members);
    } catch (error) {
      return res.status(500).json({ error: "Failed to load team members" });
    }
  },
);

// 2. List pending invites (owner only)
teamRouter.get(
  "/invites",
  requireAuth,
  requireOwner,
  async (req: AuthRequest, res: Response): Promise<any> => {
    try {
      const invites = await prisma.workspaceInvite.findMany({
        where: { workspaceId: req.user!.workspaceId, expiresAt: { gt: new Date() } },
        select: { id: true, email: true, role: true, createdAt: true, expiresAt: true },
        orderBy: { createdAt: "desc" },
      });
      return res.json(invites);
    } catch (error) {
      return res.status(500).json({ error: "Failed to load invites" });
    }
  },
);

// 3. Create an invite (owner only). No email-sending infrastructure exists
// yet, so this returns a shareable link for the owner to send manually.
teamRouter.post(
  "/invite",
  requireAuth,
  requireOwner,
  idempotent,
  authLimiter,
  async (req: AuthRequest, res: Response): Promise<any> => {
    try {
      const workspaceId = req.user!.workspaceId;
      const { email } = req.body;

      if (!email || typeof email !== "string") {
        return res.status(400).json({ error: "Email is required" });
      }

      const cleanEmail = normalizeEmail(email);
      if (!EMAIL_REGEX.test(cleanEmail)) {
        return res.status(400).json({ error: "Please provide a valid email address" });
      }

      const existingMember = await prisma.user.findFirst({
        where: { workspaceId, email: cleanEmail },
      });
      if (existingMember) {
        return res.status(409).json({ error: "This person is already on your team." });
      }

      // Replace any existing pending invite for this email so re-inviting
      // just refreshes the link instead of erroring on a duplicate.
      await prisma.workspaceInvite.deleteMany({
        where: { workspaceId, email: cleanEmail },
      });

      const token = crypto.randomBytes(32).toString("hex");
      const expiresAt = new Date(Date.now() + INVITE_EXPIRY_DAYS * 24 * 60 * 60 * 1000);

      await prisma.workspaceInvite.create({
        data: {
          workspaceId,
          email: cleanEmail,
          role: "MEMBER",
          token,
          invitedBy: req.user!.userId,
          expiresAt,
        },
      });

      return res.status(201).json({
        inviteUrl: `${FRONTEND_URL}/invite/${token}`,
        email: cleanEmail,
        expiresAt,
      });
    } catch (error) {
      return res.status(500).json({ error: "Failed to create invite" });
    }
  },
);

// 4. Cancel a pending invite (owner only)
teamRouter.delete(
  "/invite/:id",
  requireAuth,
  requireOwner,
  async (req: AuthRequest, res: Response): Promise<any> => {
    try {
      const id = req.params.id as string;
      const result = await prisma.workspaceInvite.deleteMany({
        where: { id, workspaceId: req.user!.workspaceId },
      });

      if (result.count === 0) {
        return res.status(404).json({ error: "Invite not found" });
      }
      return res.json({ success: true });
    } catch (error) {
      return res.status(500).json({ error: "Failed to cancel invite" });
    }
  },
);

// 5. Public: look up invite details for the accept page, before login
teamRouter.get(
  "/invite/:token",
  async (req: Request, res: Response): Promise<any> => {
    try {
      const token = req.params.token as string;
      const invite = await prisma.workspaceInvite.findUnique({
        where: { token },
        include: { workspace: { select: { name: true } } },
      });

      if (!invite || invite.expiresAt < new Date()) {
        if (invite) {
          await prisma.workspaceInvite.delete({ where: { id: invite.id } }).catch(() => {});
        }
        return res.status(404).json({ error: "This invite is invalid or has expired." });
      }

      return res.json({
        workspaceName: invite.workspace.name,
        email: invite.email,
        role: invite.role,
      });
    } catch (error) {
      return res.status(500).json({ error: "Failed to load invite" });
    }
  },
);

// 6. Accept an invite. Must be logged in as the invited email address —
// this stops anyone who merely has the link (e.g. forwarded by accident)
// from joining a workspace they weren't actually invited to.
teamRouter.post(
  "/invite/:token/accept",
  requireAuth,
  async (req: AuthRequest, res: Response): Promise<any> => {
    try {
      const token = req.params.token as string;
      const invite = await prisma.workspaceInvite.findUnique({
        where: { token },
      });

      if (!invite || invite.expiresAt < new Date()) {
        return res.status(404).json({ error: "This invite is invalid or has expired." });
      }

      const currentUser = await prisma.user.findUnique({
        where: { id: req.user!.userId },
      });
      if (!currentUser) {
        return res.status(401).json({ error: "Unauthorized" });
      }

      // The invite is tied to an address, so that address must be proven.
      if (!currentUser.emailVerifiedAt) {
        return res.status(403).json({
          error: "Verify your email address before accepting an invite.",
          code: "EMAIL_NOT_VERIFIED",
        });
      }

      if (currentUser.email.toLowerCase() !== invite.email.toLowerCase()) {
        return res.status(403).json({
          error: `This invite was sent to ${invite.email}. Log in with that email to accept it.`,
        });
      }

      const previousWorkspaceId = currentUser.workspaceId;

      const updatedUser = await prisma.$transaction(async (tx) => {
        const u = await tx.user.update({
          where: { id: currentUser.id },
          data: { workspaceId: invite.workspaceId, role: invite.role },
        });

        await tx.workspaceInvite.delete({ where: { id: invite.id } });

        // Clean up the old personal workspace if this was its only member
        // and it holds nothing of value. Deleting cascades to pages, docs,
        // chats and any paid Pro time, so a set-up workspace is kept.
        if (previousWorkspaceId !== invite.workspaceId) {
          const [remaining, pages, docs, previous] = await Promise.all([
            tx.user.count({ where: { workspaceId: previousWorkspaceId } }),
            tx.connectedPage.count({ where: { workspaceId: previousWorkspaceId } }),
            tx.document.count({ where: { workspaceId: previousWorkspaceId } }),
            tx.workspace.findUnique({ where: { id: previousWorkspaceId }, select: { plan: true } }),
          ]);
          if (remaining === 0 && pages === 0 && docs === 0 && previous?.plan === "STARTER") {
            await tx.workspace
              .delete({ where: { id: previousWorkspaceId } })
              .catch(() => {});
          }
        }

        return u;
      });

      // A fresh token is required: workspaceId changed, and the old token's
      // claim would fail the requireAuth DB check anyway.
      startSession(res, updatedUser);

      return res.json({
        user: {
          id: updatedUser.id,
          name: updatedUser.name,
          email: updatedUser.email,
          workspaceId: updatedUser.workspaceId,
          role: updatedUser.role,
          hasPassword: updatedUser.passwordHash !== null,
          emailVerified: true,
        },
      });
    } catch (error) {
      console.error("Accept invite error:", error);
      return res.status(500).json({ error: "Failed to accept invite" });
    }
  },
);

// 7. Remove a team member (owner only). The removed member gets a fresh
// personal workspace rather than being left with a dangling workspaceId —
// and since requireAuth re-checks workspace membership against the DB on
// every request, their access to the shared workspace is revoked
// immediately rather than waiting for their existing token to expire.
teamRouter.delete(
  "/members/:userId",
  requireAuth,
  requireOwner,
  async (req: AuthRequest, res: Response): Promise<any> => {
    try {
      const workspaceId = req.user!.workspaceId;
      const { userId } = req.params as { userId: string };

      if (userId === req.user!.userId) {
        return res.status(400).json({ error: "You can't remove yourself from the team." });
      }

      const target = await prisma.user.findFirst({ where: { id: userId, workspaceId } });
      if (!target) {
        return res.status(404).json({ error: "Team member not found" });
      }

      await prisma.$transaction(async (tx) => {
        const newWorkspace = await tx.workspace.create({
          data: { name: `${target.name.split(" ")[0]}'s Workspace` },
        });

        await tx.user.update({
          where: { id: userId },
          data: { workspaceId: newWorkspace.id, role: "OWNER" },
        });
      });

      disconnectUserSockets(userId);

      return res.json({ success: true });
    } catch (error) {
      return res.status(500).json({ error: "Failed to remove team member" });
    }
  },
);
