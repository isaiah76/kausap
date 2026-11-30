import { useState, useRef, useEffect, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { Send } from "lucide-react";
import { apiFetch } from "../../../lib/api";
import { useAuth } from "../../../context/AuthContext";
import { CustomSelect } from "../ui";

interface ChatLine {
  role: "user" | "model";
  text: string;
  action?: string;
  error?: boolean;
}

const WELCOME_MESSAGE: ChatLine = {
  role: "model",
  text: "Hi there! I'm your AI assistant. Feel free to test me out!",
};

const DEFAULT_TEMP_CONFIG = {
  instructions: "",
  tone: "friendly",
  language: "auto",
  answerLength: "concise",
};

// In-memory module cache (persists during SPA tab switching, resets on browser refresh)
let inMemoryMessages: ChatLine[] = [WELCOME_MESSAGE];
let inMemoryTempConfig = { ...DEFAULT_TEMP_CONFIG };

export function PlaygroundTab() {
  const { refreshUsage } = useAuth();
  const [messages, setMessages] = useState<ChatLine[]>(inMemoryMessages);
  const [input, setInput] = useState("");
  const [tempConfig, setTempConfig] = useState(inMemoryTempConfig);

  const endRef = useRef<HTMLDivElement>(null);

  const updateConfig = (key: keyof typeof DEFAULT_TEMP_CONFIG, val: string) => {
    setTempConfig((prev) => {
      const next = { ...prev, [key]: val };
      inMemoryTempConfig = next;
      return next;
    });
  };

  const setConversation = (next: ChatLine[]) => {
    inMemoryMessages = next;
    setMessages(next);
  };

  const send = useMutation({
    mutationFn: ({ userMsg, history, handoffOffered }: { userMsg: string; history: ChatLine[]; handoffOffered: boolean }) =>
      apiFetch<{ reply: string; action?: string }>("/chat/playground", {
        method: "POST",
        body: JSON.stringify({
          message: userMsg,
          // Error bubbles are not part of the conversation the model should see.
          chatHistory: history.filter((m) => !m.error).map(({ role, text }) => ({ role, text })),
          customPersona: tempConfig.instructions.trim() || undefined,
          tone: tempConfig.tone,
          language: tempConfig.language,
          answerLength: tempConfig.answerLength,
          handoffOffered,
        }),
      }),
    onSuccess: (data, { history }) => {
      setConversation([...history, { role: "model", text: data.reply, action: data.action }]);
      refreshUsage();
    },
    onError: (err, { history }) => {
      setConversation([
        ...history,
        { role: "model", text: `Something went wrong: ${err.message}`, error: true },
      ]);
    },
  });
  const loading = send.isPending;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  const handleSend = (e: FormEvent) => {
    e.preventDefault();
    if (!input.trim() || loading) return;

    const userMsg = input.trim();
    setInput("");

    // A pending "connect you to a person?" offer is the bot's previous action.
    const handoffOffered = messages[messages.length - 1]?.action === "offer_human";
    const history: ChatLine[] = [...messages, { role: "user", text: userMsg }];
    setConversation(history);
    send.mutate({ userMsg, history, handoffOffered });
  };

  const handleClear = () => {
    const cleared: ChatLine[] = [
      {
        role: "model",
        text: "Sandbox cleared. Type a message below to test AI responses.",
      },
    ];
    inMemoryMessages = cleared;
    setMessages(cleared);
  };

  const handleResetConfig = () => {
    inMemoryTempConfig = { ...DEFAULT_TEMP_CONFIG };
    setTempConfig({ ...DEFAULT_TEMP_CONFIG });
  };

  return (
    <div className="dash-playground-view" style={{ height: "100%" }}>
      <div className="dash-playground-card">
        {/* Main Chat Area */}
        <div className="dash-playground-chat">
          <div className="dash-playground-messages" style={{ flex: 1 }}>
            {messages.map((msg, idx) => (
              <div
                key={idx}
                className={`dash-play-bubble-wrap ${msg.role === "user" ? "user" : "model"}`}
              >
                <div className="dash-play-bubble">{msg.text}</div>
                {msg.action === "escalate" && (
                  <div style={{ fontSize: "0.75rem", color: "var(--muted)", marginTop: "0.25rem" }}>
                    Would hand off to a human
                  </div>
                )}
              </div>
            ))}

            {loading && (
              <div className="dash-play-bubble-wrap model">
                <div className="dash-play-bubble dash-play-bubble-loading">
                  <span className="dash-typing-dot" />
                  <span className="dash-typing-dot" />
                  <span className="dash-typing-dot" />
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          <form className="dash-playground-form" onSubmit={handleSend}>
            <input
              type="text"
              placeholder="Enter a message..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={loading}
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              style={{
                backgroundColor:
                  input.trim() && !loading ? "#ffffff" : "var(--overlay-md)",
                color: input.trim() && !loading ? "#000000" : "var(--muted)",
                border:
                  input.trim() && !loading
                    ? "1px solid #ffffff"
                    : "1px solid var(--line)",
                borderRadius: "8px",
                width: "50px",
                height: "50px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: input.trim() && !loading ? "pointer" : "not-allowed",
                transition: "all 0.15s ease",
                boxShadow:
                  input.trim() && !loading
                    ? "0 2px 8px rgba(255, 255, 255, 0.2)"
                    : "none",
                flexShrink: 0,
              }}
            >
              <Send size={15} />
            </button>
          </form>
        </div>

        {/* Right: Sandbox Configuration Sidebar */}
        <div className="dash-playground-sidebar">
          {/* Form Fields */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "1rem",
              overflowY: "auto",
            }}
          >
            {/* Custom Instructions */}
            <div className="dash-field" style={{ marginTop: 0 }}>
              <label className="dash-field-label">System Prompt</label>
              <textarea
                className="dash-field-textarea"
                rows={4}
                placeholder="Enter system prompt here..."
                value={tempConfig.instructions}
                onChange={(e) => updateConfig("instructions", e.target.value)}
                style={{ fontSize: "0.82rem" }}
              />
            </div>

            {/* Tone */}
            <div className="dash-field" style={{ marginTop: 0 }}>
              <label className="dash-field-label">Tone of Voice</label>
              <CustomSelect
                value={tempConfig.tone}
                onChange={(val) => updateConfig("tone", val)}
                fullWidth
                size="sm"
                options={[
                  { value: "friendly", label: "Friendly" },
                  { value: "professional", label: "Professional" },
                  { value: "casual", label: "Casual" },
                  { value: "enthusiastic", label: "Enthusiastic" },
                ]}
              />
            </div>

            {/* Language */}
            <div className="dash-field" style={{ marginTop: 0 }}>
              <label className="dash-field-label">Language</label>
              <CustomSelect
                value={tempConfig.language}
                onChange={(val) => updateConfig("language", val)}
                fullWidth
                size="sm"
                options={[
                  { value: "auto", label: "Auto-detect" },
                  { value: "en", label: "English" },
                  { value: "fil_en", label: "Taglish (Filipino + English)" },
                  { value: "fil", label: "Tagalog / Filipino" },
                  { value: "ceb", label: "Cebuano / Bisaya" },
                  { value: "es", label: "Spanish" },
                  { value: "fr", label: "French" },
                  { value: "de", label: "German" },
                  { value: "ja", label: "Japanese" },
                  { value: "zh", label: "Chinese (Simplified)" },
                  { value: "pt", label: "Portuguese" },
                  { value: "ar", label: "Arabic" },
                ]}
              />
            </div>

            {/* Answer Length */}
            <div className="dash-field" style={{ marginTop: 0 }}>
              <label className="dash-field-label">Answer Length</label>
              <CustomSelect
                value={tempConfig.answerLength}
                onChange={(val) => updateConfig("answerLength", val)}
                fullWidth
                size="sm"
                options={[
                  { value: "concise", label: "Short" },
                  { value: "balanced", label: "Medium" },
                  { value: "detailed", label: "Detailed" },
                ]}
              />
            </div>
          </div>

          {/* Bottom Action Buttons (Side by Side) */}
          <div
            style={{
              display: "flex",
              flexDirection: "row",
              gap: "0.5rem",
              marginTop: "1.25rem",
              paddingTop: "1rem",
              borderTop: "1px solid var(--line)",
            }}
          >
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={handleClear}
              style={{
                flex: 1,
                justifyContent: "center",
                fontSize: "0.78rem",
                padding: "0.45rem 0.4rem",
                whiteSpace: "nowrap",
              }}
            >
              Clear chat
            </button>

            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={handleResetConfig}
              style={{
                flex: 1,
                justifyContent: "center",
                fontSize: "0.78rem",
                padding: "0.45rem 0.4rem",
                whiteSpace: "nowrap",
              }}
            >
              Reset
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
