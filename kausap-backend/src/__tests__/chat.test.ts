import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";
import express from "express";
import type { Server } from "http";

const mocks = vi.hoisted(() => ({
  consumeAiMessage: vi.fn(),
  refundAiMessage: vi.fn(),
  workspaceFindUnique: vi.fn(),
  retrieveRelevantContext: vi.fn(),
  generateChatbotReply: vi.fn(),
}));

vi.mock("../lib/prisma.js", () => ({
  prisma: { workspace: { findUnique: mocks.workspaceFindUnique } },
}));

vi.mock("../lib/limits.js", () => ({
  PLAN_CONFIG: {
    STARTER: { model: "test-model" },
    PRO: { model: "test-model" },
  },
  consumeAiMessage: mocks.consumeAiMessage,
  refundAiMessage: mocks.refundAiMessage,
}));

vi.mock("../lib/retrieval.js", () => ({
  retrieveRelevantContext: mocks.retrieveRelevantContext,
}));

vi.mock("../lib/ai.js", () => ({
  generateChatbotReply: mocks.generateChatbotReply,
}));

vi.mock("../lib/aiConfig.js", () => ({
  getAiConfig: () => ({ chat: { demoModel: "test-model" } }),
}));

vi.mock("../middleware/rateLimiter.js", () => ({
  chatBurstLimiter: (_req: any, _res: any, next: any) => next(),
  demoLimiter: (_req: any, _res: any, next: any) => next(),
}));

vi.mock("../middleware/auth.js", () => ({
  requireAuth: (req: any, _res: any, next: any) => {
    req.user = { userId: "u1", workspaceId: "w1", role: "OWNER" };
    next();
  },
}));

import { chatRouter } from "../routes/chat.js";

let server: Server;
let base: string;

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use("/chat", chatRouter);
  await new Promise<void>((r) => (server = app.listen(0, r)));
  base = `http://127.0.0.1:${(server.address() as any).port}/chat`;
});

afterAll(() => server.close());
beforeEach(() => vi.resetAllMocks());

describe("POST /chat/playground quota refund", () => {
  const post = () =>
    fetch(`${base}/playground`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "hello" }),
    });

  it("refunds quota when retrieval fails", async () => {
    mocks.consumeAiMessage.mockResolvedValue({ allowed: true, remaining: 9, plan: "STARTER" });
    mocks.refundAiMessage.mockResolvedValue(undefined);
    mocks.workspaceFindUnique.mockResolvedValue({
      id: "w1",
      agentName: "Bot",
      agentInstructions: null,
      agentTone: "friendly",
      agentLanguage: "en",
      agentAnswerLength: "concise",
      agentHandoffEnabled: true,
    });
    mocks.retrieveRelevantContext.mockRejectedValue(new Error("embedding down"));

    const res = await post();
    expect(res.status).toBe(500);
    expect(mocks.refundAiMessage).toHaveBeenCalledWith("w1");
  });

  it("refunds quota when generateChatbotReply throws", async () => {
    mocks.consumeAiMessage.mockResolvedValue({ allowed: true, remaining: 9, plan: "STARTER" });
    mocks.refundAiMessage.mockResolvedValue(undefined);
    mocks.workspaceFindUnique.mockResolvedValue({
      id: "w1",
      agentName: "Bot",
      agentInstructions: null,
      agentTone: "friendly",
      agentLanguage: "en",
      agentAnswerLength: "concise",
      agentHandoffEnabled: true,
    });
    mocks.retrieveRelevantContext.mockResolvedValue("ctx");
    mocks.generateChatbotReply.mockRejectedValue(new Error("provider down"));

    const res = await post();
    expect(res.status).toBe(500);
    expect(mocks.refundAiMessage).toHaveBeenCalledWith("w1");
  });

  it("does not refund quota when reply succeeds", async () => {
    mocks.consumeAiMessage.mockResolvedValue({ allowed: true, remaining: 9, plan: "STARTER" });
    mocks.workspaceFindUnique.mockResolvedValue({
      id: "w1",
      agentName: "Bot",
      agentInstructions: null,
      agentTone: "friendly",
      agentLanguage: "en",
      agentAnswerLength: "concise",
      agentHandoffEnabled: true,
    });
    mocks.retrieveRelevantContext.mockResolvedValue("ctx");
    mocks.generateChatbotReply.mockResolvedValue({ reply: "Hi!", action: "none" });

    const res = await post();
    expect(res.status).toBe(200);
    expect(mocks.refundAiMessage).not.toHaveBeenCalled();
  });
});
