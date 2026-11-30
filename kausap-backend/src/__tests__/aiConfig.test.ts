import { describe, it, expect } from "vitest";
import { DEFAULT_MODELS, EMBEDDING_DIMENSIONS, resolveAiConfig } from "../lib/aiConfig.js";

describe("resolveAiConfig", () => {
  it("defaults to gemini when only GEMINI_API_KEY is set", () => {
    const cfg = resolveAiConfig({ GEMINI_API_KEY: "gem-secret" });

    expect(cfg.chat).toEqual({
      provider: "gemini",
      apiKey: "gem-secret",
      baseURL: undefined,
      model: DEFAULT_MODELS.gemini.chat,
      starterModel: DEFAULT_MODELS.gemini.chat,
      proModel: DEFAULT_MODELS.gemini.chat,
      demoModel: DEFAULT_MODELS.gemini.chat,
    });
    expect(cfg.embedding).toEqual({
      provider: "gemini",
      apiKey: "gem-secret",
      baseURL: undefined,
      model: DEFAULT_MODELS.gemini.embedding,
      dimensions: EMBEDDING_DIMENSIONS,
    });
    expect(cfg.transcribe).toEqual({
      provider: "gemini",
      apiKey: "gem-secret",
      baseURL: undefined,
      model: DEFAULT_MODELS.gemini.chat,
    });
  });

  it("configures openai directly with provider-specific defaults", () => {
    const cfg = resolveAiConfig({
      AI_PROVIDER: "openai",
      OPENAI_API_KEY: "sk-openai",
    });

    expect(cfg.chat.provider).toBe("openai");
    expect(cfg.chat.apiKey).toBe("sk-openai");
    expect(cfg.chat.model).toBe(DEFAULT_MODELS.openai.chat);
    expect(cfg.embedding.provider).toBe("openai");
    expect(cfg.embedding.model).toBe(DEFAULT_MODELS.openai.embedding);
    expect(cfg.transcribe.provider).toBe("openai");
    expect(cfg.transcribe.model).toBe(DEFAULT_MODELS.openai.chat);
  });

  it("supports keyless local openai-compatible servers via AI_BASE_URL", () => {
    const cfg = resolveAiConfig({
      AI_PROVIDER: "openai",
      AI_BASE_URL: "http://localhost:11434/v1",
      AI_MODEL: "llama3.1",
      AI_EMBEDDING_MODEL: "nomic-embed-text",
    });

    expect(cfg.chat.apiKey).toBe("not-needed");
    expect(cfg.chat.baseURL).toBe("http://localhost:11434/v1");
    expect(cfg.chat.model).toBe("llama3.1");
    expect(cfg.embedding.apiKey).toBe("not-needed");
    expect(cfg.embedding.baseURL).toBe("http://localhost:11434/v1");
    expect(cfg.embedding.model).toBe("nomic-embed-text");
  });

  it("supports anthropic chat with separate embedding provider", () => {
    const cfg = resolveAiConfig({
      AI_PROVIDER: "anthropic",
      ANTHROPIC_API_KEY: "sk-ant",
      AI_EMBEDDING_PROVIDER: "openai",
      OPENAI_API_KEY: "sk-openai",
    });

    expect(cfg.chat.provider).toBe("anthropic");
    expect(cfg.chat.model).toBe(DEFAULT_MODELS.anthropic.chat);
    expect(cfg.embedding.provider).toBe("openai");
    expect(cfg.embedding.apiKey).toBe("sk-openai");
    expect(cfg.transcribe.provider).toBe("anthropic");
    expect(cfg.transcribe.model).toBe(DEFAULT_MODELS.anthropic.chat);
  });

  it("fails fast when anthropic is selected without AI_EMBEDDING_PROVIDER", () => {
    expect(() =>
      resolveAiConfig({
        AI_PROVIDER: "anthropic",
        ANTHROPIC_API_KEY: "sk-ant",
      }),
    ).toThrow(/AI_EMBEDDING_PROVIDER/);
  });

  it("fails fast on missing keys or invalid provider names", () => {
    expect(() => resolveAiConfig({})).toThrow(/GEMINI_API_KEY/);
    expect(() => resolveAiConfig({ AI_PROVIDER: "openai" })).toThrow(/OPENAI_API_KEY/);
    expect(() => resolveAiConfig({ AI_PROVIDER: "unknown", AI_API_KEY: "k" })).toThrow(
      /Invalid AI_PROVIDER/,
    );
    expect(() =>
      resolveAiConfig({
        AI_PROVIDER: "gemini",
        GEMINI_API_KEY: "k",
        AI_EMBEDDING_PROVIDER: "invalid",
      }),
    ).toThrow(/Invalid AI_EMBEDDING_PROVIDER/);
  });

  it("applies per-tier and per-capability model and endpoint overrides", () => {
    const cfg = resolveAiConfig({
      AI_PROVIDER: "openai",
      AI_API_KEY: "or-key",
      AI_BASE_URL: "https://openrouter.ai/api/v1",
      AI_MODEL: "openai/gpt-4o-mini",
      AI_STARTER_MODEL: "meta-llama/llama-3.3-70b-instruct",
      AI_PRO_MODEL: "anthropic/claude-sonnet-4",
      AI_DEMO_MODEL: "google/gemini-2.5-flash",
      AI_EMBEDDING_PROVIDER: "gemini",
      AI_EMBEDDING_API_KEY: "gem-key",
      AI_TRANSCRIBE_PROVIDER: "anthropic",
      AI_TRANSCRIBE_API_KEY: "ant-key",
      AI_TRANSCRIBE_MODEL: "claude-sonnet-4-6",
    });

    expect(cfg.chat.starterModel).toBe("meta-llama/llama-3.3-70b-instruct");
    expect(cfg.chat.proModel).toBe("anthropic/claude-sonnet-4");
    expect(cfg.chat.demoModel).toBe("google/gemini-2.5-flash");
    expect(cfg.embedding.provider).toBe("gemini");
    expect(cfg.embedding.apiKey).toBe("gem-key");
    expect(cfg.embedding.baseURL).toBeUndefined();
    expect(cfg.transcribe.provider).toBe("anthropic");
    expect(cfg.transcribe.apiKey).toBe("ant-key");
    expect(cfg.transcribe.model).toBe("claude-sonnet-4-6");
  });
});
