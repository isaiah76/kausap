import { memo } from "react";
import { Avatar } from "../ui";
import { displayName, formatRelativeTime } from "./inboxUtils";
import type { Session } from "../../../types/api";

interface SessionRowProps {
  session: Session;
  selected: boolean;
  unread: boolean;
  onSelect: (id: string) => void;
}

export const SessionRow = memo(function SessionRow({ session: s, selected, unread, onSelect }: SessionRowProps) {
  const name = displayName(s);
  const last = s.messages?.[0];

  return (
    <button
      type="button"
      onClick={() => onSelect(s.id)}
      className={`dash-session-item ${selected ? "active" : ""}`}
    >
      <div
        className="dash-session-header"
        style={{ marginBottom: "0.25rem", display: "flex", justifyContent: "space-between", alignItems: "center" }}
      >
        <div className="dash-session-identity">
          <Avatar src={s.profilePic} name={name} size={32} />
          <span className="dash-session-name" style={{ fontWeight: unread ? 600 : 500 }}>
            {name}
          </span>
        </div>
        <span style={{ fontSize: "0.72rem", color: "var(--muted)", flexShrink: 0, marginLeft: "0.5rem" }}>
          {formatRelativeTime(s.lastActivity)}
        </span>
      </div>

      <div
        className="dash-session-footer"
        style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.5rem" }}
      >
        <p
          className="dash-session-preview"
          style={{ color: unread ? "var(--fg)" : "var(--muted)", fontWeight: unread ? 500 : 400, flex: 1 }}
        >
          {last?.text || (last?.attachmentUrl ? "Sent an image" : "No message yet")}
        </p>
        {unread && (
          <span
            style={{
              width: "7px",
              height: "7px",
              borderRadius: "50%",
              backgroundColor: "var(--success, #22c55e)",
              flexShrink: 0,
            }}
          />
        )}
      </div>
    </button>
  );
});
