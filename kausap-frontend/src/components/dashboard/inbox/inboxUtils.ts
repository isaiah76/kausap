import type { Session } from "../../../types/api";

export const LAST_SESSION_KEY = "kausap_last_session_id";
const READ_KEY = "kausap_read_timestamps";

export function getReadTimestamps(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(READ_KEY) || "{}");
  } catch {
    return {};
  }
}

export function markSessionReadInStorage(sessionId: string) {
  const map = getReadTimestamps();
  map[sessionId] = new Date().toISOString();
  localStorage.setItem(READ_KEY, JSON.stringify(map));
  window.dispatchEvent(new CustomEvent("kausap_unread_updated"));
}

export const displayName = (s: Pick<Session, "name" | "psid">) => s.name || `Customer #${s.psid.slice(-5)}`;

export function formatRelativeTime(dateString?: string | null) {
  if (!dateString) return "";
  const date = new Date(dateString);
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);

  if (diffSec < 60) return "Just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h`;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function formatMessageTime(dateString?: string | null) {
  if (!dateString) return "";
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return "";

  const now = new Date();
  const isToday =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  const timeStr = date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  if (isToday) return timeStr;

  const isThisYear = date.getFullYear() === now.getFullYear();
  const dateStr = date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    ...(isThisYear ? {} : { year: "numeric" }),
  });
  return `${dateStr} · ${timeStr}`;
}

export interface SessionFilters {
  query: string;
  pageId: string;
  status: string;
}

/** Search matches name, Facebook id and the last message; page and mode filters are exact. */
export function filterSessions(sessions: Session[], { query, pageId, status }: SessionFilters): Session[] {
  const q = query.trim().toLowerCase();
  return sessions.filter((s) => {
    if (pageId !== "ALL" && (s.page?.pageId || s.pageId) !== pageId) return false;
    if (status !== "ALL" && s.status !== status) return false;
    if (!q) return true;
    return (
      !!s.name?.toLowerCase().includes(q) ||
      !!s.psid?.toLowerCase().includes(q) ||
      !!s.messages?.some((m) => m.text?.toLowerCase().includes(q))
    );
  });
}

export type SessionListRow =
  | { kind: "header"; key: string; pageName: string; count: number }
  | { kind: "session"; key: string; session: Session };

/** Sessions grouped under a header per page, flattened into one list a virtualizer can window. */
export function buildRows(sessions: Session[]): SessionListRow[] {
  const groups = new Map<string, { pageName: string; sessions: Session[] }>();
  for (const s of sessions) {
    const pageId = s.page?.pageId || s.pageId || "default";
    if (!groups.has(pageId)) groups.set(pageId, { pageName: s.page?.pageName || "Facebook Page", sessions: [] });
    groups.get(pageId)!.sessions.push(s);
  }

  const rows: SessionListRow[] = [];
  groups.forEach((group, pageId) => {
    rows.push({ kind: "header", key: `h-${pageId}`, pageName: group.pageName, count: group.sessions.length });
    group.sessions.forEach((session) => rows.push({ kind: "session", key: session.id, session }));
  });
  return rows;
}
