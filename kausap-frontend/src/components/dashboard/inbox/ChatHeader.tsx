import { useEffect, useRef, useState } from "react";
import { ArrowLeft, MoreVertical } from "lucide-react";
import { Avatar } from "../ui";
import { displayName } from "./inboxUtils";
import type { ChatStatus, Session } from "../../../types/api";

interface ChatHeaderProps {
  session: Pick<Session, "name" | "psid" | "profilePic"> & { status: ChatStatus };
  onBack: () => void;
  onToggleStatus: () => void;
  onDelete: () => void;
}

const menuItemStyle = {
  width: "100%",
  textAlign: "left" as const,
  background: "transparent",
  border: "none",
  borderRadius: "6px",
  padding: "0.5rem 0.75rem",
  fontSize: "0.82rem",
  cursor: "pointer",
  whiteSpace: "nowrap" as const,
  transition: "background 0.15s ease",
};

export function ChatHeader({ session, onBack, onToggleStatus, onDelete }: ChatHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const name = displayName(session);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menuOpen]);

  const hover = (color: string) => ({
    onMouseEnter: (e: React.MouseEvent<HTMLElement>) => (e.currentTarget.style.background = color),
    onMouseLeave: (e: React.MouseEvent<HTMLElement>) => (e.currentTarget.style.background = "transparent"),
  });

  return (
    <div className="dash-thread-header">
      <div className="dash-thread-identity">
        <button type="button" className="dash-inbox-mobile-back" onClick={onBack} aria-label="Back to conversations">
          <ArrowLeft size={18} />
          <span>Back</span>
        </button>
        <Avatar src={session.profilePic} name={name} size={38} />
        <div>
          <h4 style={{ margin: 0, fontSize: "1.05rem" }}>{name}</h4>
        </div>
      </div>

      <div ref={menuRef} style={{ position: "relative" }}>
        <button
          type="button"
          className="dash-icon-btn"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-label="More options"
          style={{ padding: "0.45rem", borderRadius: "6px", background: menuOpen ? "var(--overlay-md)" : "transparent" }}
        >
          <MoreVertical size={18} />
        </button>

        {menuOpen && (
          <div
            style={{
              position: "absolute",
              top: "calc(100% + 6px)",
              right: 0,
              minWidth: "150px",
              background: "var(--panel-bg)",
              backdropFilter: "blur(20px)",
              WebkitBackdropFilter: "blur(20px)",
              border: "1px solid var(--line-strong)",
              borderRadius: "10px",
              boxShadow: "var(--shadow-modal)",
              padding: "0.35rem",
              display: "flex",
              flexDirection: "column",
              gap: "2px",
              zIndex: 50,
            }}
          >
            <button
              type="button"
              style={{ ...menuItemStyle, color: "var(--fg)" }}
              {...hover("var(--overlay-sm)")}
              onClick={() => {
                setMenuOpen(false);
                onToggleStatus();
              }}
            >
              {session.status === "HUMAN_HANDOFF" ? "Enable AI Messages" : "Disable AI Messages"}
            </button>
            <button
              type="button"
              style={{ ...menuItemStyle, color: "var(--danger)" }}
              {...hover("rgba(239, 68, 68, 0.1)")}
              onClick={() => {
                setMenuOpen(false);
                onDelete();
              }}
            >
              Delete chat
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
