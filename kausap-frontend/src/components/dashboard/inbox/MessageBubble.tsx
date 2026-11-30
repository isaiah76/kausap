import { memo } from "react";
import { formatMessageTime } from "./inboxUtils";
import { resolveAssetUrl } from "../../../lib/api";
import type { Message } from "../../../types/api";

interface MessageBubbleProps {
  message: Message;
  firstUnread: boolean;
  onRetry: (message: Message) => void;
}

const senderClass = (m: Message) => (m.sender === "USER" ? "inbound" : m.sender === "BOT" ? "bot" : "human-agent");

export const MessageBubble = memo(function MessageBubble({ message: m, firstUnread, onRetry }: MessageBubbleProps) {
  const time = formatMessageTime(m.createdAt);

  return (
    <>
      {firstUnread && (
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", margin: "0.85rem 0", width: "100%" }}>
          <div style={{ flex: 1, height: "1px", background: "rgba(239, 68, 68, 0.35)" }} />
          <span
            style={{
              fontSize: "0.7rem",
              color: "var(--danger)",
              fontWeight: 700,
              textTransform: "uppercase",
              letterSpacing: "0.06em",
            }}
          >
            New Messages
          </span>
          <div style={{ flex: 1, height: "1px", background: "rgba(239, 68, 68, 0.35)" }} />
        </div>
      )}

      <div className={`dash-msg-wrap ${senderClass(m)}`} style={{ opacity: m.pending ? 0.6 : 1 }}>
        <div className="dash-msg-bubble">
          {m.attachmentUrl && (() => {
            const attachmentSrc = resolveAssetUrl(m.attachmentUrl);
            return (
              <img
                src={attachmentSrc}
                alt="Attachment"
                loading="lazy"
                style={{
                  display: "block",
                  maxWidth: "240px",
                  maxHeight: "240px",
                  borderRadius: "10px",
                  marginBottom: m.text ? "0.4rem" : 0,
                  cursor: "pointer",
                }}
                onClick={() => window.open(attachmentSrc, "_blank", "noopener,noreferrer")}
              />
            );
          })()}
          {m.text && <span>{m.text}</span>}
        </div>

        {m.failed ? (
          <span style={{ fontSize: "0.72rem", color: "var(--danger)", marginTop: "0.25rem", alignSelf: "flex-end" }}>
            Not sent ·{" "}
            <button
              type="button"
              onClick={() => onRetry(m)}
              style={{ background: "none", border: "none", color: "inherit", textDecoration: "underline", cursor: "pointer", padding: 0, font: "inherit" }}
            >
              Retry
            </button>
          </span>
        ) : (
          time && (
            <span
              style={{
                fontSize: "0.68rem",
                color: "var(--muted-2)",
                marginTop: "0.25rem",
                padding: "0 0.35rem",
                alignSelf: m.sender === "USER" ? "flex-start" : "flex-end",
              }}
            >
              {m.pending ? "Sending..." : time}
            </span>
          )
        )}
      </div>
    </>
  );
});
