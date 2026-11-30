export type ChatProvider = "gemini" | "openai" | "anthropic";
export type EmbeddingProvider = "gemini" | "openai";

export interface ChatConfig {
  provider: ChatProvider;
  apiKey: string;
  baseURL?: string;
  model: string;
  starterModel: string;
  proModel: string;
  demoModel: string;
}

export interface EmbeddingConfig {
  provider: EmbeddingProvider;
  apiKey: string;
  baseURL?: string;
  model: string;
  dimensions: typeof EMBEDDING_DIMENSIONS;
}

export interface TranscribeConfig {
  provider: ChatProvider;
  apiKey: string;
  baseURL?: string;
  model: string;
}

export interface AiConfig {
  chat: ChatConfig;
  embedding: EmbeddingConfig;
  transcribe: TranscribeConfig;
}

export const EMBEDDING_DIMENSIONS = 768 as const;

export const DEFAULT_MODELS = {
  gemini: {
    chat: "gemini-3.1-flash-lite",
    embedding: "gemini-embedding-001",
  },
  openai: {
    chat: "gpt-4.1-mini",
    embedding: "text-embedding-3-small",
  },
  anthropic: {
    chat: "claude-haiku-4-5",
  },
} as const;

const CHAT_PROVIDERS: ReadonlySet<string> = new Set<ChatProvider>(["gemini", "openai", "anthropic"]);
const EMBEDDING_PROVIDERS: ReadonlySet<string> = new Set<EmbeddingProvider>(["gemini", "openai"]);

const PROVIDER_KEY_VARS: Record<ChatProvider, string> = {
  gemini: "GEMINI_API_KEY",
  openai: "OPENAI_API_KEY",
  anthropic: "ANTHROPIC_API_KEY",
};

const clean = (value: string | undefined): string => (value ?? "").trim();

function parseChatProvider(raw: string | undefined, envVar: string, fallback: ChatProvider): ChatProvider {
  const value = clean(raw).toLowerCase();
  if (!value) return fallback;
  if (!CHAT_PROVIDERS.has(value)) {
    throw new Error(`Invalid ${envVar} "${value}". Expected gemini, openai, or anthropic.`);
  }
  return value as ChatProvider;
}

function parseEmbeddingProvider(raw: string | undefined, chatProvider: ChatProvider): EmbeddingProvider {
  const value = clean(raw).toLowerCase();
  const resolved = value || chatProvider;
  if (resolved === "anthropic") {
    throw new Error(
      "Anthropic does not provide an embeddings API. Set AI_EMBEDDING_PROVIDER=gemini or openai.",
    );
  }
  if (!EMBEDDING_PROVIDERS.has(resolved)) {
    throw new Error(`Invalid AI_EMBEDDING_PROVIDER "${resolved}". Expected gemini or openai.`);
  }
  return resolved as EmbeddingProvider;
}

function resolveKey(
  provider: ChatProvider,
  explicitKey: string | undefined,
  explicitVar: string,
  chatProvider: ChatProvider,
  chatKey: string | undefined,
  baseURL: string | undefined,
  env: NodeJS.ProcessEnv,
): string {
  const providerKeyVar = PROVIDER_KEY_VARS[provider];
  const candidate =
    clean(explicitKey) ||
    (provider === chatProvider ? clean(chatKey) : "") ||
    clean(env[providerKeyVar]);

  if (candidate) return candidate;

  // Local OpenAI-compatible servers (e.g. Ollama) do not require a real key,
  // while the OpenAI SDK rejects empty strings.
  if (provider === "openai" && baseURL) {
    return "not-needed";
  }

  const vars = [explicitVar];
  if (provider === chatProvider && explicitVar !== "AI_API_KEY") vars.push("AI_API_KEY");
  vars.push(providerKeyVar);
  throw new Error(`Missing API key for AI provider "${provider}". Set ${vars.join(" or ")}.`);
}

/** Resolves chat, embedding, and transcription provider config from env. */
export function resolveAiConfig(env: NodeJS.ProcessEnv = process.env): AiConfig {
  const chatProvider = parseChatProvider(env.AI_PROVIDER, "AI_PROVIDER", "gemini");
  const chatBaseURL = clean(env.AI_BASE_URL) || undefined;
  const chatApiKey = resolveKey(
    chatProvider,
    env.AI_API_KEY,
    "AI_API_KEY",
    chatProvider,
    env.AI_API_KEY,
    chatBaseURL,
    env,
  );
  const chatModel = clean(env.AI_MODEL) || DEFAULT_MODELS[chatProvider].chat;

  const embeddingProvider = parseEmbeddingProvider(env.AI_EMBEDDING_PROVIDER, chatProvider);
  const embeddingBaseURL =
    clean(env.AI_EMBEDDING_BASE_URL) || (embeddingProvider === chatProvider ? chatBaseURL : undefined);
  const embeddingApiKey = resolveKey(
    embeddingProvider,
    env.AI_EMBEDDING_API_KEY,
    "AI_EMBEDDING_API_KEY",
    chatProvider,
    chatApiKey,
    embeddingBaseURL,
    env,
  );
  const embeddingModel = clean(env.AI_EMBEDDING_MODEL) || DEFAULT_MODELS[embeddingProvider].embedding;

  const transcribeProvider = parseChatProvider(
    env.AI_TRANSCRIBE_PROVIDER,
    "AI_TRANSCRIBE_PROVIDER",
    chatProvider,
  );
  const transcribeBaseURL =
    clean(env.AI_TRANSCRIBE_BASE_URL) || (transcribeProvider === chatProvider ? chatBaseURL : undefined);
  const transcribeApiKey = resolveKey(
    transcribeProvider,
    env.AI_TRANSCRIBE_API_KEY,
    "AI_TRANSCRIBE_API_KEY",
    chatProvider,
    chatApiKey,
    transcribeBaseURL,
    env,
  );
  const transcribeModel =
    clean(env.AI_TRANSCRIBE_MODEL) ||
    (transcribeProvider === chatProvider ? chatModel : DEFAULT_MODELS[transcribeProvider].chat);

  return {
    chat: {
      provider: chatProvider,
      apiKey: chatApiKey,
      baseURL: chatBaseURL,
      model: chatModel,
      starterModel: clean(env.AI_STARTER_MODEL) || chatModel,
      proModel: clean(env.AI_PRO_MODEL) || chatModel,
      demoModel: clean(env.AI_DEMO_MODEL) || chatModel,
    },
    embedding: {
      provider: embeddingProvider,
      apiKey: embeddingApiKey,
      baseURL: embeddingBaseURL,
      model: embeddingModel,
      dimensions: EMBEDDING_DIMENSIONS,
    },
    transcribe: {
      provider: transcribeProvider,
      apiKey: transcribeApiKey,
      baseURL: transcribeBaseURL,
      model: transcribeModel,
    },
  };
}

export function getAiConfig(): AiConfig {
  return resolveAiConfig(process.env);
}

export function validateAiConfig(): AiConfig {
  return getAiConfig();
}
