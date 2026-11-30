import { describe, it, expect, vi, beforeEach } from "vitest";

const mocks = vi.hoisted(() => ({
  connectedPageFindUnique: vi.fn(),
  chatSessionFindUnique: vi.fn(),
  chatSessionCreate: vi.fn(),
  chatSessionUpdate: vi.fn(),
  messageFindUnique: vi.fn(),
  messageCreate: vi.fn(),
  messageFindMany: vi.fn(),
  retrieveRelevantContext: vi.fn(),
  generateChatbotReply: vi.fn(),
  sendMetaMessage: vi.fn(),
  getUserProfile: vi.fn(),
  emitToPageAndWorkspace: vi.fn(),
  consumeAiMessage: vi.fn(),
  refundAiMessage: vi.fn(),
}));

vi.mock("bullmq", () => ({
  Worker: class {},
}));

vi.mock("../queues/messageQueue.js", () => ({
  redisConnection: {},
}));

vi.mock("../lib/prisma.js", () => ({
  prisma: {
    connectedPage: { findUnique: mocks.connectedPageFindUnique },
    chatSession: {
      findUnique: mocks.chatSessionFindUnique,
      create: mocks.chatSessionCreate,
      update: mocks.chatSessionUpdate,
    },
    message: {
      findUnique: mocks.messageFindUnique,
      create: mocks.messageCreate,
      findMany: mocks.messageFindMany,
    },
  },
}));

vi.mock("../lib/retrieval.js", () => ({
  retrieveRelevantContext: mocks.retrieveRelevantContext,
}));

vi.mock("../lib/ai.js", () => ({
  generateChatbotReply: mocks.generateChatbotReply,
}));

vi.mock("../lib/meta.js", () => ({
  sendMetaMessage: mocks.sendMetaMessage,
  getUserProfile: mocks.getUserProfile,
}));

vi.mock("../lib/secrets.js", () => ({
  decryptSecret: (s: string) => s,
}));

vi.mock("../lib/socket.js", () => ({
  emitToPageAndWorkspace: mocks.emitToPageAndWorkspace,
}));

vi.mock("../lib/limits.js", () => ({
  PLAN_CONFIG: {
    STARTER: { model: "starter-model" },
    PRO: { model: "pro-model" },
  },
  consumeAiMessage: mocks.consumeAiMessage,
  refundAiMessage: mocks.refundAiMessage,
}));

import { processMetaMessageJob } from "../workers/metaWorker.js";

const basePage = {
  id: "cp1",
  pageId: "fb_page_1",
  workspaceId: "w1",
  accessToken: "page-tok",
  personaPrompt: null,
  workspace: {
    id: "w1",
    agentName: "Bot",
    agentEnabled: true,
    agentInstructions: null,
    agentLanguage: "en",
    agentTone: "friendly",
    agentAnswerLength: "concise",
    agentHandoffEnabled: true,
  },
};

const baseSession = {
  id: "s1",
  workspaceId: "w1",
  pageId: "cp1",
  psid: "psid1",
  status: "BOT_ACTIVE" as const,
  handoffOffered: false,
};

const makeJob = (over: Partial<{ text: string; messageId: string }> = {}) =>
  ({
    id: "j1",
    data: {
      pageId: "fb_page_1",
      senderPsid: "psid1",
      messageId: over.messageId ?? "mid_1",
      text: over.text ?? "What are your hours?",
    },
  }) as any;

beforeEach(() => {
  vi.resetAllMocks();
  mocks.connectedPageFindUnique.mockResolvedValue(basePage);
  mocks.chatSessionFindUnique.mockResolvedValue(baseSession);
  mocks.messageFindUnique.mockResolvedValue(null);
  mocks.messageCreate.mockImplementation(async ({ data }: any) => ({ id: "m1", ...data }));
  mocks.messageFindMany.mockResolvedValue([{ sender: "USER", text: "What are your hours?" }]);
  mocks.retrieveRelevantContext.mockResolvedValue("Open 9-5");
  mocks.consumeAiMessage.mockResolvedValue({ allowed: true, remaining: 99, plan: "STARTER" });
  mocks.refundAiMessage.mockResolvedValue(undefined);
  mocks.generateChatbotReply.mockResolvedValue({ reply: "We open 9-5.", action: "none" });
  mocks.sendMetaMessage.mockResolvedValue({ message_id: "fb_out" });
  mocks.chatSessionUpdate.mockResolvedValue(baseSession);
});

describe("processMetaMessageJob", () => {
  it("processes an inbound message, sends reply, and broadcasts socket events", async () => {
    await processMetaMessageJob(makeJob());

    expect(mocks.consumeAiMessage).toHaveBeenCalledWith("w1");
    expect(mocks.sendMetaMessage).toHaveBeenCalledWith({
      pageAccessToken: "page-tok",
      recipientPsid: "psid1",
      text: "We open 9-5.",
    });
    expect(mocks.messageCreate).toHaveBeenCalledTimes(2);
    expect(mocks.messageCreate.mock.calls[1][0].data.mid).toBe("bot:mid_1");
    expect(mocks.emitToPageAndWorkspace).toHaveBeenCalledWith(
      "fb_page_1",
      "w1",
      "message_received",
      expect.objectContaining({ sessionId: "s1" }),
    );
  });

  it("recovers from concurrent P2002 session creation by re-fetching", async () => {
    mocks.chatSessionFindUnique.mockResolvedValueOnce(null).mockResolvedValueOnce(baseSession);
    mocks.getUserProfile.mockResolvedValue({ first_name: "Ana", last_name: "Cruz" });
    mocks.chatSessionCreate.mockRejectedValue({ code: "P2002" });

    await processMetaMessageJob(makeJob());

    expect(mocks.chatSessionFindUnique).toHaveBeenCalledTimes(2);
    expect(mocks.sendMetaMessage).toHaveBeenCalledTimes(1);
  });

  it("skips duplicate reply when bot response already exists", async () => {
    mocks.messageFindUnique
      .mockResolvedValueOnce({ id: "m_user", mid: "mid_1" })
      .mockResolvedValueOnce({ id: "m_bot" });

    await processMetaMessageJob(makeJob());

    expect(mocks.consumeAiMessage).not.toHaveBeenCalled();
    expect(mocks.sendMetaMessage).not.toHaveBeenCalled();
  });

  it("flips session to HUMAN_HANDOFF when quota is exhausted", async () => {
    mocks.consumeAiMessage.mockResolvedValue({ allowed: false, remaining: 0, plan: "STARTER" });

    await processMetaMessageJob(makeJob());

    expect(mocks.chatSessionUpdate).toHaveBeenCalledWith({
      where: { id: "s1" },
      data: { status: "HUMAN_HANDOFF" },
    });
    expect(mocks.emitToPageAndWorkspace).toHaveBeenCalledWith("fb_page_1", "w1", "session_updated", {
      sessionId: "s1",
      pageId: "fb_page_1",
      status: "HUMAN_HANDOFF",
    });
    expect(mocks.sendMetaMessage).not.toHaveBeenCalled();
  });

  it("refunds quota and rethrows if Meta delivery fails", async () => {
    mocks.sendMetaMessage.mockRejectedValue(new Error("Meta 500"));

    await expect(processMetaMessageJob(makeJob())).rejects.toThrow("Meta 500");
    expect(mocks.refundAiMessage).toHaveBeenCalledWith("w1");
  });

  it("updates handoff state and broadcasts session_updated on escalation", async () => {
    mocks.chatSessionFindUnique.mockResolvedValue({ ...baseSession, handoffOffered: true });
    mocks.generateChatbotReply.mockResolvedValue({
      reply: "A team member will reply soon.",
      action: "escalate",
    });

    await processMetaMessageJob(makeJob({ text: "yes please" }));

    expect(mocks.chatSessionUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "s1" },
        data: expect.objectContaining({ status: "HUMAN_HANDOFF", handoffOffered: false }),
      }),
    );
    expect(mocks.emitToPageAndWorkspace).toHaveBeenCalledWith("fb_page_1", "w1", "session_updated", {
      sessionId: "s1",
      pageId: "fb_page_1",
      status: "HUMAN_HANDOFF",
    });
  });
});
