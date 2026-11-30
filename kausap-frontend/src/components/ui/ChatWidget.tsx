import { useEffect, useRef, useState, type FormEvent } from "react";
import { MessageSquare, Send, X, Loader2 } from "lucide-react";
import { LogoMark } from "./LogoMark";
import { apiFetch } from "../../lib/api";

const INITIAL_MESSAGES = [
  {
    id: 1,
    from: "in",
    text: "Hi there! 👋 I'm Kausap AI. Ask me anything about how I can automate your customer support.",
    time: "Just now",
  },
];

export function ChatWidget() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState(INITIAL_MESSAGES);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    setTimeout(() => inputRef.current?.focus(), 150);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    const el = bodyRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, loading, open]);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || loading) return;

    const now = new Date();
    const timeStr = now.toLocaleTimeString([], {
      hour: "numeric",
      minute: "2-digit",
    });

    const userMsg = { id: Date.now(), from: "out", text, time: timeStr };
    const nextMessages = [...messages, userMsg];

    setMessages(nextMessages);
    setDraft("");
    setLoading(true);

    try {
      const chatHistory = nextMessages.map((m) => ({
        role: m.from === "out" ? "user" : "model",
        text: m.text,
      }));

      const data = await apiFetch("/chat/demo", {
        method: "POST",
        body: JSON.stringify({
          message: text,
          chatHistory,
        }),
      });

      const replyTime = new Date().toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
      });

      setMessages((prev) => [
        ...prev,
        {
          id: Date.now() + 1,
          from: "in",
          text: data.reply || "Sorry, I was unable to process your request.",
          time: replyTime,
        },
      ]);
    } catch (err) {
      const errorTime = new Date().toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
      });

      setMessages((prev) => [
        ...prev,
        {
          id: Date.now() + 1,
          from: "in",
          text: `Error: ${(err as Error).message || "Unable to connect to the AI server."}`,
          time: errorTime,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <button
        type="button"
        className="chat-fab"
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? "Close chat" : "Open chat"}
        aria-expanded={open}
      >
        {open ? <X size={24} /> : <MessageSquare size={24} />}
      </button>

      <div
        className={`chat-panel ${open ? "chat-panel-open" : ""}`}
        role="dialog"
        aria-label="Kausap Chat Preview"
        aria-hidden={!open}
      >
        <div className="chat-panel-header">
          <div className="chat-header-info">
            <div className="chat-avatar">
              <LogoMark size={20} />
              <span className="chat-status-dot" />
            </div>
            <div>
              <h3 className="chat-header-title">Kausap AI Assistant</h3>
            </div>
          </div>
          <button
            type="button"
            className="chat-close-btn"
            onClick={() => setOpen(false)}
            aria-label="Close chat window"
          >
            <X size={18} />
          </button>
        </div>

        <div className="chat-panel-body" ref={bodyRef}>
          <div className="chat-timestamp-badge">Today</div>

          {messages.map((m) => (
            <div
              key={m.id}
              className={`chat-message-row ${
                m.from === "out" ? "chat-row-out" : "chat-row-in"
              }`}
            >
              <div
                className={`chat-bubble ${
                  m.from === "out" ? "chat-bubble-out" : "chat-bubble-in"
                }`}
              >
                {m.text}
              </div>
              <span className="chat-msg-time">{m.time}</span>
            </div>
          ))}

          {loading && (
            <div className="chat-message-row chat-row-in">
              <div
                className="chat-bubble chat-bubble-in"
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "0.4rem",
                  padding: "0.6rem 0.8rem",
                }}
              >
                <Loader2 size={14} className="animate-spin" />
                <span style={{ fontSize: "0.8rem", color: "var(--muted)" }}>
                  Thinking...
                </span>
              </div>
            </div>
          )}
        </div>

        <form className="chat-panel-form" onSubmit={send}>
          <div className="chat-input-wrapper">
            <input
              ref={inputRef}
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Ask a question..."
              aria-label="Message text"
              tabIndex={open ? 0 : -1}
              disabled={loading}
            />
            <button
              type="submit"
              className="chat-send-btn"
              disabled={!draft.trim() || loading}
              aria-label="Send message"
              tabIndex={open ? 0 : -1}
            >
              <Send size={15} />
            </button>
          </div>
        </form>
      </div>
    </>
  );
}
