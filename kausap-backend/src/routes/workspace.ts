import { Router, Response } from "express";
import { requireAuth, requireOwner, AuthRequest } from "../middleware/auth.js";
import { getActiveWorkspacePlan, PLAN_CONFIG } from "../lib/limits.js";
import { prisma } from "../lib/prisma.js";
import type { AgentProfile, Usage } from "../types/api.js";

export const workspaceRouter = Router();

workspaceRouter.get(
  "/usage",
  requireAuth,
  async (req: AuthRequest, res: Response): Promise<any> => {
    try {
      const workspaceId = req.user?.workspaceId;
      if (!workspaceId) return res.status(401).json({ error: "Unauthorized" });

      const { workspace, isPro, daysRemaining } = await getActiveWorkspacePlan(workspaceId);
      const config = PLAN_CONFIG[workspace.plan];

      return res.json({
        plan: workspace.plan,
        planName: config.name,
        isPro,
        daysRemaining,
        messagesUsed: workspace.messagesUsed,
        messageLimit: config.maxMonthlyMessages,
        cycleStartDate: new Date(workspace.cycleStartDate).toISOString(),
        proExpiresAt: workspace.proExpiresAt
          ? new Date(workspace.proExpiresAt).toISOString()
          : null,
        paymentsEnabled: process.env.PAYMENTS_ENABLED === "true",
      } satisfies Usage);
    } catch (error) {
      console.error("Workspace Usage Error:", error);
      return res.status(500).json({ error: "Failed to fetch workspace usage" });
    }
  },
);

workspaceRouter.get(
  "/agent",
  requireAuth,
  async (req: AuthRequest, res: Response): Promise<any> => {
    try {
      const workspaceId = req.user?.workspaceId;
      if (!workspaceId) return res.status(401).json({ error: "Unauthorized" });

      const workspace = await prisma.workspace.findUnique({
        where: { id: workspaceId },
      });

      if (!workspace) return res.status(404).json({ error: "Workspace not found" });

      return res.json({
        name: workspace.agentName || "Kausap Assistant",
        isEnabled: workspace.agentEnabled ?? true,
        instructions: workspace.agentInstructions || "",
        language: workspace.agentLanguage || "fil_en",
        tone: workspace.agentTone || "friendly",
        answerLength: workspace.agentAnswerLength || "concise",
        handoffEnabled: workspace.agentHandoffEnabled,
      } satisfies AgentProfile);
    } catch (error) {
      console.error("Workspace GET Agent Error:", error);
      return res.status(500).json({ error: "Failed to fetch agent profile" });
    }
  },
);

workspaceRouter.put(
  "/agent",
  requireAuth,
  requireOwner,
  async (req: AuthRequest, res: Response): Promise<any> => {
    try {
      const workspaceId = req.user?.workspaceId;
      if (!workspaceId) return res.status(401).json({ error: "Unauthorized" });

      const { name, isEnabled, instructions, language, tone, answerLength, handoffEnabled } = req.body;

      const updated = await prisma.workspace.update({
        where: { id: workspaceId },
        data: {
          agentName: typeof name === "string" ? name : undefined,
          agentEnabled: typeof isEnabled === "boolean" ? isEnabled : undefined,
          agentInstructions: typeof instructions === "string" ? instructions : undefined,
          agentLanguage: typeof language === "string" ? language : undefined,
          agentTone: typeof tone === "string" ? tone : undefined,
          agentAnswerLength: typeof answerLength === "string" ? answerLength : undefined,
          agentHandoffEnabled: typeof handoffEnabled === "boolean" ? handoffEnabled : undefined,
        },
      });

      return res.json({
        name: updated.agentName,
        isEnabled: updated.agentEnabled,
        instructions: updated.agentInstructions,
        language: updated.agentLanguage,
        tone: updated.agentTone,
        answerLength: updated.agentAnswerLength,
        handoffEnabled: updated.agentHandoffEnabled,
      } satisfies AgentProfile);
    } catch (error) {
      console.error("Workspace PUT Agent Error:", error);
      return res.status(500).json({ error: "Failed to update agent profile" });
    }
  },
);
