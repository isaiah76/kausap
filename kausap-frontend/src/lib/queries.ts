import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { apiFetch } from "./api";
import { queryKeys } from "./queryKeys";
import { useAuth } from "../context/AuthContext";
import type {
  AgentProfile,
  ConnectedPage,
  DocumentRow,
  Invite,
  Member,
  Message,
  Session,
  SessionWithMessages,
} from "../types/api";

// Must match SESSIONS_PAGE_SIZE / MESSAGES_PAGE_SIZE in the backend's routes/inbox.ts.
export const SESSIONS_PAGE_SIZE = 200;
export const MESSAGES_PAGE_SIZE = 500;

interface Gate {
  /** Extra condition on top of "someone is logged in". */
  enabled?: boolean;
}

function useLoggedIn(enabled = true) {
  const { currentUser } = useAuth();
  return !!currentUser && enabled;
}

export function usePages({ enabled }: Gate = {}) {
  return useQuery({
    queryKey: queryKeys.pages,
    queryFn: () => apiFetch<ConnectedPage[]>("/pages"),
    enabled: useLoggedIn(enabled),
  });
}

export function useAgent({ enabled }: Gate = {}) {
  return useQuery({
    queryKey: queryKeys.agent,
    queryFn: () => apiFetch<AgentProfile>("/workspace/agent"),
    enabled: useLoggedIn(enabled),
  });
}

export function useDocuments({ enabled }: Gate = {}) {
  return useQuery({
    queryKey: queryKeys.documents,
    queryFn: () => apiFetch<DocumentRow[]>("/documents"),
    enabled: useLoggedIn(enabled),
  });
}

export function useMembers({ enabled }: Gate = {}) {
  return useQuery({
    queryKey: queryKeys.members,
    queryFn: () => apiFetch<Member[]>("/team/members"),
    enabled: useLoggedIn(enabled),
  });
}

export function useInvites({ enabled }: Gate = {}) {
  return useQuery({
    queryKey: queryKeys.invites,
    queryFn: () => apiFetch<Invite[]>("/team/invites"),
    enabled: useLoggedIn(enabled),
  });
}

/** Newest first; the next page is "older than the last row we have". */
export function useSessions({ enabled }: Gate = {}) {
  return useInfiniteQuery({
    queryKey: queryKeys.sessions,
    queryFn: ({ pageParam }) =>
      apiFetch<Session[]>(
        pageParam ? `/inbox/sessions?before=${encodeURIComponent(pageParam)}` : "/inbox/sessions",
      ),
    initialPageParam: "",
    getNextPageParam: (last) =>
      last.length >= SESSIONS_PAGE_SIZE ? last[last.length - 1].lastActivity : undefined,
    enabled: useLoggedIn(enabled),
  });
}

/** Page 0 is the newest messages; each next page is older. */
export function useMessages(sessionId: string | null) {
  return useInfiniteQuery({
    queryKey: queryKeys.messages(sessionId ?? ""),
    queryFn: ({ pageParam }) =>
      apiFetch<SessionWithMessages>(
        pageParam
          ? `/inbox/sessions/${sessionId}/messages?before=${encodeURIComponent(pageParam)}`
          : `/inbox/sessions/${sessionId}/messages`,
      ),
    initialPageParam: "",
    getNextPageParam: (last) =>
      last.messages.length >= MESSAGES_PAGE_SIZE ? last.messages[0].createdAt : undefined,
    enabled: useLoggedIn(!!sessionId),
  });
}

/** Oldest to newest, across every loaded page. */
export function flattenMessages(pages: SessionWithMessages[] | undefined): Message[] {
  if (!pages) return [];
  return [...pages].reverse().flatMap((p) => p.messages);
}
