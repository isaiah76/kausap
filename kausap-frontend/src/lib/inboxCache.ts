import type { InfiniteData } from "@tanstack/react-query";
import type { ChatStatus, Message, Session, SessionWithMessages } from "../types/api";

// Pure updaters for the inbox query caches, used by the live socket events and
// by optimistic mutations. They never mutate their input.

type SessionsData = InfiniteData<Session[], string>;
type ChatData = InfiniteData<SessionWithMessages, string>;

/** Moves the session to the top with `message` as its latest. `found` is false if it isn't loaded. */
export function applyMessageToSessions(
  data: SessionsData | undefined,
  sessionId: string,
  message: Message,
): { data: SessionsData | undefined; found: boolean } {
  if (!data) return { data, found: false };

  let target: Session | undefined;
  const pages = data.pages.map((page) =>
    page.filter((s) => {
      if (s.id !== sessionId) return true;
      target = s;
      return false;
    }),
  );
  if (!target) return { data, found: false };

  const updated: Session = { ...target, lastActivity: message.createdAt, messages: [message] };
  pages[0] = [updated, ...pages[0]];
  return { data: { ...data, pages }, found: true };
}

export function applyStatusToSessions(
  data: SessionsData | undefined,
  sessionId: string,
  status: ChatStatus,
): SessionsData | undefined {
  if (!data) return data;
  return {
    ...data,
    pages: data.pages.map((page) => page.map((s) => (s.id === sessionId ? { ...s, status } : s))),
  };
}

export function removeSession(data: SessionsData | undefined, sessionId: string): SessionsData | undefined {
  if (!data) return data;
  return { ...data, pages: data.pages.map((page) => page.filter((s) => s.id !== sessionId)) };
}

/** Adds a message to the newest page unless it is already there. */
export function applyMessageToChat(data: ChatData | undefined, message: Message): ChatData | undefined {
  if (!data) return data;
  const exists = data.pages.some((p) =>
    p.messages.some((m) => m.id === message.id || (!!message.mid && m.mid === message.mid)),
  );
  if (exists) return data;
  const [newest, ...older] = data.pages;
  return { ...data, pages: [{ ...newest, messages: [...newest.messages, message] }, ...older] };
}

/** Swaps an optimistic message for the saved one (or just removes it if the saved one already arrived). */
export function replaceChatMessage(
  data: ChatData | undefined,
  tempId: string,
  saved: Message,
): ChatData | undefined {
  if (!data) return data;
  const savedAlreadyThere = data.pages.some((p) => p.messages.some((m) => m.id === saved.id));
  return {
    ...data,
    pages: data.pages.map((p) => ({
      ...p,
      messages: p.messages.flatMap((m) =>
        m.id !== tempId ? [m] : savedAlreadyThere ? [] : [saved],
      ),
    })),
  };
}

export function updateChatMessage(
  data: ChatData | undefined,
  id: string,
  patch: Partial<Message>,
): ChatData | undefined {
  if (!data) return data;
  return {
    ...data,
    pages: data.pages.map((p) => ({
      ...p,
      messages: p.messages.map((m) => (m.id === id ? { ...m, ...patch } : m)),
    })),
  };
}

export function applyStatusToChat(data: ChatData | undefined, status: ChatStatus): ChatData | undefined {
  if (!data) return data;
  return { ...data, pages: data.pages.map((p) => ({ ...p, status })) };
}
