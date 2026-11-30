import { Router, Request, Response } from "express";
import { requireAuth, AuthRequest } from "../middleware/auth.js";
import { retrieveRelevantContext } from "../lib/retrieval.js";
import { generateChatbotReply } from "../lib/ai.js";
import { getAiConfig } from "../lib/aiConfig.js";
import { consumeAiMessage, refundAiMessage, PLAN_CONFIG } from "../lib/limits.js";
import { prisma } from "../lib/prisma.js";
import { chatBurstLimiter, demoLimiter } from "../middleware/rateLimiter.js";

export const chatRouter = Router();

const MAX_MESSAGE_LENGTH = 4000;
const MAX_HISTORY_MESSAGES = 20;
const MAX_PERSONA_LENGTH = 2000;

function sanitizeChatHistory(chatHistory: unknown): { role: "user" | "model"; text: string }[] {
  if (!Array.isArray(chatHistory)) return [];

  return chatHistory
    .filter(
      (entry): entry is { role?: string; text: string } =>
        !!entry && typeof entry.text === "string",
    )
    .slice(-MAX_HISTORY_MESSAGES)
    .map((entry) => ({
      role: entry.role === "model" ? ("model" as const) : ("user" as const),
      text: entry.text.slice(0, MAX_MESSAGE_LENGTH),
    }));
}

// Public demo endpoint for landing page visitors
chatRouter.post("/demo", demoLimiter, async (req: Request, res: Response): Promise<any> => {
  try {
    const { message, chatHistory } = req.body;

    if (!message?.trim()) {
      return res.status(400).json({ error: "Message is required" });
    }

    if (message.length > MAX_MESSAGE_LENGTH) {
      return res.status(400).json({
        error: `Message is too long (max ${MAX_MESSAGE_LENGTH} characters).`,
      });
    }

    const { reply } = await generateChatbotReply({
      model: getAiConfig().chat.demoModel,
      personaPrompt:
        "You are Kausap, an AI customer support assistant. Answer strictly in clear, professional English. Keep responses concise, helpful, and direct (1 to 3 sentences maximum). Avoid long paragraphs.",
      fileContext:
        "Kausap is an AI SaaS platform that connects to Facebook Messenger and Instagram Direct. It features custom document ingestion (pgvector embeddings), real-time live inbox takeover for human agents, and 24/7 automated support.",
      chatHistory: sanitizeChatHistory(chatHistory),
      incomingMessage: message,
    });

    return res.json({ reply });
  } catch (error) {
    console.error("Demo Chat Error:", error);
    return res.status(500).json({ error: "Failed to generate demo response" });
  }
});

// Authenticated playground endpoint with isolated sandbox configuration
chatRouter.post(
  "/playground",
  requireAuth,
  chatBurstLimiter,
  async (req: AuthRequest, res: Response): Promise<any> => {
    const workspaceId = req.user?.workspaceId;
    if (!workspaceId) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    let quotaConsumed = false;
    try {
      const { message, chatHistory, customPersona, tone, language, answerLength, handoffOffered } =
        req.body;

      if (!message?.trim()) {
        return res.status(400).json({ error: "Message is required" });
      }

      if (message.length > MAX_MESSAGE_LENGTH) {
        return res.status(400).json({
          error: `Message is too long (max ${MAX_MESSAGE_LENGTH} characters).`,
        });
      }

      // 1. Quota consumption check
      const { allowed, remaining, plan } = await consumeAiMessage(workspaceId);
      if (!allowed) {
        return res.status(403).json({
          error: "Monthly message quota reached. Please upgrade to Pro.",
          code: "QUOTA_EXCEEDED",
        });
      }
      quotaConsumed = true;

      // 2. Fetch workspace defaults as fallback
      const workspace = await prisma.workspace.findUnique({
        where: { id: workspaceId },
      });

      if (!workspace) {
        await refundAiMessage(workspaceId).catch((e) =>
          console.error("Failed to refund AI message:", e),
        );
        return res.status(404).json({ error: "Workspace not found" });
      }

      const assignedModel = PLAN_CONFIG[plan].model;

      // 3. Resolve temporary parameters (playground overrides take precedence)
      const effectivePersona =
        typeof customPersona === "string" && customPersona.trim().length > 0
          ? customPersona.slice(0, MAX_PERSONA_LENGTH)
          : workspace.agentInstructions || undefined;

      const effectiveTone = typeof tone === "string" ? tone : workspace.agentTone;
      const effectiveLanguage = typeof language === "string" ? language : workspace.agentLanguage;
      const effectiveLength =
        typeof answerLength === "string" ? answerLength : workspace.agentAnswerLength;

      // 4. Retrieve RAG document context
      const fileContext = await retrieveRelevantContext(workspaceId, message);

      // 5. Generate AI response using effective parameters
      const { reply, action } = await generateChatbotReply({
        model: assignedModel,
        agentName: workspace.agentName,
        personaPrompt: effectivePersona,
        language: effectiveLanguage,
        tone: effectiveTone,
        answerLength: effectiveLength,
        fileContext,
        chatHistory: sanitizeChatHistory(chatHistory),
        incomingMessage: message,
        // The playground has no stored session, so the caller says whether an offer is pending.
        handoff: { enabled: workspace.agentHandoffEnabled, offered: handoffOffered === true },
      });

      return res.json({
        reply,
        action,
        modelUsed: assignedModel,
        remainingQuota: remaining,
      });
    } catch (error) {
      if (quotaConsumed) {
        await refundAiMessage(workspaceId).catch((e) =>
          console.error("Failed to refund AI message:", e),
        );
      }
      console.error("Playground Chat Error:", error);
      return res.status(500).json({ error: "Failed to generate response" });
    }
  },
);
