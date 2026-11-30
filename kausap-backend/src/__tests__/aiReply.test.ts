import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const sdk = vi.hoisted(() => ({
  geminiGenerate: vi.fn(),
  geminiEmbed: vi.fn(),
  openaiChatCreate: vi.fn(),
  openaiEmbedCreate: vi.fn(),
  anthropicCreate: vi.fn(),
}));

vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    models = {
      generateContent: sdk.geminiGenerate,
      embedContent: sdk.geminiEmbed,
    };
  },
  Type: { OBJECT: "OBJECT", STRING: "STRING" },
}));

vi.mock("openai", () => ({
  default: class {
    chat = { completions: { create: sdk.openaiChatCreate } };
    embeddings = { create: sdk.openaiEmbedCreate };
  },
}));

vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    messages = { create: sdk.anthropicCreate };
  },
}));

import {
  generateChatbotReply,
  getEmbeddings,
  normalizeAnthropicMessages,
  parseModelReply,
  resetAiClients,
  transcribeFile,
} from "../lib/ai.js";

const on = (offered = false) => ({ enabled: true, offered });
const vec768 = (val = 0.1) => Array.from({ length: 768 }, () => val);
const savedEnv = { ...process.env };

function clearAiEnv() {
  for (const key of Object.keys(process.env)) {
    if (
      key.startsWith("AI_") ||
      key === "GEMINI_API_KEY" ||
      key === "OPENAI_API_KEY" ||
      key === "ANTHROPIC_API_KEY"
    ) {
      delete process.env[key];
    }
  }
}

beforeEach(() => {
  vi.clearAllMocks();
  resetAiClients();
  clearAiEnv();
});

afterEach(() => {
  process.env = { ...savedEnv };
  resetAiClients();
});

describe("parseModelReply", () => {
  it("reads reply and action from JSON", () => {
    expect(parseModelReply('{"reply":" Connect you to a person? ","action":"offer_human"}', on())).toEqual({
      reply: "Connect you to a person?",
      action: "offer_human",
    });
  });

  it("strips markdown json fences before parsing", () => {
    expect(
      parseModelReply('```json\n{"reply":"Hello!","action":"none"}\n```', on()),
    ).toEqual({ reply: "Hello!", action: "none" });
  });

  it("turns an escalation that was never offered into an honest offer", () => {
    expect(parseModelReply('{"reply":"Connecting you now!","action":"escalate"}', on(false))).toEqual({
      reply: "Would you like me to connect you to a team member?",
      action: "offer_human",
    });
    expect(parseModelReply('{"reply":"Connecting you now!","action":"escalate"}', on(true))).toEqual({
      reply: "Connecting you now!",
      action: "escalate",
    });
  });

  it("ignores actions when handoff is off", () => {
    expect(
      parseModelReply('{"reply":"ok","action":"offer_human"}', { enabled: false, offered: false }).action,
    ).toBe("none");
  });

  it("uses plain text as the reply when the model skips JSON", () => {
    expect(parseModelReply("We open at 6am.", on())).toEqual({ reply: "We open at 6am.", action: "none" });
    expect(parseModelReply('{"reply":""}', on()).action).toBe("none");
  });

  it("falls back to an apology on empty output", () => {
    expect(parseModelReply(undefined, on()).reply).toMatch(/Sorry/);
  });
});

describe("normalizeAnthropicMessages", () => {
  it("drops leading assistant messages, merges consecutive roles, and avoids trailing duplicate", () => {
    const out = normalizeAnthropicMessages(
      [
        { role: "model", text: "stale greeting" },
        { role: "user", text: "hi" },
        { role: "user", text: "hours?" },
      ],
      "hours?",
    );
    expect(out).toEqual([{ role: "user", content: "hi\n\nhours?" }]);
  });

  it("appends incoming message when different from last history turn", () => {
    const out = normalizeAnthropicMessages(
      [
        { role: "user", text: "hi" },
        { role: "model", text: "hello" },
      ],
      "price?",
    );
    expect(out).toEqual([
      { role: "user", content: "hi" },
      { role: "assistant", content: "hello" },
      { role: "user", content: "price?" },
    ]);
  });
});

describe("multi-provider dispatch", () => {
  it("dispatches chat replies to gemini", async () => {
    process.env.GEMINI_API_KEY = "gem-key";
    sdk.geminiGenerate.mockResolvedValue({ text: '{"reply":"Open 9-5.","action":"none"}' });

    const res = await generateChatbotReply({
      fileContext: "Hours: 9-5",
      chatHistory: [],
      incomingMessage: "When do you open?",
    });

    expect(res).toEqual({ reply: "Open 9-5.", action: "none" });
    expect(sdk.geminiGenerate).toHaveBeenCalledWith(
      expect.objectContaining({
        model: "gemini-3.1-flash-lite",
        config: expect.objectContaining({ responseMimeType: "application/json" }),
      }),
    );
  });

  it("dispatches chat replies to openai and falls back to json_object on custom baseURL 400", async () => {
    process.env.AI_PROVIDER = "openai";
    process.env.AI_BASE_URL = "http://localhost:11434/v1";
    process.env.AI_MODEL = "llama3.1";

    sdk.openaiChatCreate
      .mockRejectedValueOnce({ status: 400 })
      .mockResolvedValueOnce({ choices: [{ message: { content: '{"reply":"From Ollama","action":"none"}' } }] });

    const res = await generateChatbotReply({
      fileContext: "ctx",
      chatHistory: [],
      incomingMessage: "hi",
    });

    expect(res).toEqual({ reply: "From Ollama", action: "none" });
    expect(sdk.openaiChatCreate).toHaveBeenCalledTimes(2);
    expect(sdk.openaiChatCreate.mock.calls[0][0].response_format.type).toBe("json_schema");
    expect(sdk.openaiChatCreate.mock.calls[1][0].response_format).toEqual({ type: "json_object" });
  });

  it("dispatches chat replies to anthropic with output_config json_schema", async () => {
    process.env.AI_PROVIDER = "anthropic";
    process.env.ANTHROPIC_API_KEY = "ant-key";
    process.env.AI_EMBEDDING_PROVIDER = "openai";
    process.env.OPENAI_API_KEY = "oa-key";

    sdk.anthropicCreate.mockResolvedValue({
      content: [{ type: "text", text: '{"reply":"From Claude","action":"offer_human"}' }],
    });

    const res = await generateChatbotReply({
      fileContext: "ctx",
      chatHistory: [{ role: "model", text: "ignored" }],
      incomingMessage: "talk to human",
      handoff: { enabled: true, offered: false },
    });

    expect(res).toEqual({ reply: "From Claude", action: "offer_human" });
    expect(sdk.anthropicCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        model: "claude-haiku-4-5",
        messages: [{ role: "user", content: "talk to human" }],
        output_config: expect.objectContaining({
          format: expect.objectContaining({ type: "json_schema" }),
        }),
      }),
    );
  });

  it("embeds with gemini and openai and enforces 768 dimensions", async () => {
    process.env.GEMINI_API_KEY = "gem-key";
    sdk.geminiEmbed.mockResolvedValue({ embeddings: [{ values: vec768(0.2) }] });
    const gemVecs = await getEmbeddings(["hello"]);
    expect(gemVecs[0]).toHaveLength(768);
    expect(sdk.geminiEmbed.mock.calls[0][0].config.outputDimensionality).toBe(768);

    resetAiClients();
    process.env.AI_EMBEDDING_PROVIDER = "openai";
    process.env.OPENAI_API_KEY = "oa-key";
    sdk.openaiEmbedCreate.mockResolvedValue({
      data: [
        { index: 1, embedding: vec768(0.4) },
        { index: 0, embedding: vec768(0.3) },
      ],
    });
    const oaVecs = await getEmbeddings(["a", "b"]);
    expect(oaVecs[0][0]).toBe(0.3);
    expect(oaVecs[1][0]).toBe(0.4);
    expect(sdk.openaiEmbedCreate.mock.calls[0][0].dimensions).toBe(768);

    sdk.openaiEmbedCreate.mockResolvedValue({ data: [{ index: 0, embedding: [0.1, 0.2] }] });
    await expect(getEmbeddings(["bad"])).rejects.toThrow(/expected 768/);
  });

  it("transcribes PDFs and images across gemini, openai, and anthropic", async () => {
    const buf = Buffer.from("sample");

    process.env.GEMINI_API_KEY = "gem-key";
    sdk.geminiGenerate.mockResolvedValue({ text: "gem text" });
    expect(await transcribeFile(buf, "application/pdf")).toBe("gem text");
    expect(sdk.geminiGenerate.mock.calls[0][0].contents[0].parts[0]).toHaveProperty("inlineData");

    resetAiClients();
    process.env.AI_TRANSCRIBE_PROVIDER = "openai";
    process.env.OPENAI_API_KEY = "oa-key";
    sdk.openaiChatCreate.mockResolvedValue({ choices: [{ message: { content: "oa pdf" } }] });
    expect(await transcribeFile(buf, "application/pdf")).toBe("oa pdf");
    expect(sdk.openaiChatCreate.mock.calls[0][0].messages[0].content[0].type).toBe("file");

    sdk.openaiChatCreate.mockResolvedValue({ choices: [{ message: { content: "oa img" } }] });
    expect(await transcribeFile(buf, "image/png")).toBe("oa img");
    expect(sdk.openaiChatCreate.mock.calls[1][0].messages[0].content[0].type).toBe("image_url");

    resetAiClients();
    process.env.AI_TRANSCRIBE_PROVIDER = "anthropic";
    process.env.ANTHROPIC_API_KEY = "ant-key";
    sdk.anthropicCreate.mockResolvedValue({ content: [{ type: "text", text: "ant pdf" }] });
    expect(await transcribeFile(buf, "application/pdf")).toBe("ant pdf");
    expect(sdk.anthropicCreate.mock.calls[0][0].messages[0].content[0].type).toBe("document");

    sdk.anthropicCreate.mockResolvedValue({ content: [{ type: "text", text: "ant img" }] });
    expect(await transcribeFile(buf, "image/png")).toBe("ant img");
    expect(sdk.anthropicCreate.mock.calls[1][0].messages[0].content[0].type).toBe("image");
  });
});
