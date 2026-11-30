import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../context/AuthContext";
import { useSocketEvent } from "../context/SocketContext";
import { queryKeys } from "../lib/queryKeys";
import {
  applyMessageToChat,
  applyMessageToSessions,
  applyStatusToChat,
  applyStatusToSessions,
} from "../lib/inboxCache";
import type { ChatStatus, Message } from "../types/api";

const REFETCH_DELAY_MS = 500;

/**
 * Keeps the inbox caches current from socket events, for every dashboard tab
 * (the sidebar's unread dot and the checklist depend on them too). Mount once
 * inside the SocketProvider.
 */
export function useInboxLiveUpdates() {
  const queryClient = useQueryClient();
  const { isStarter, refreshUsage } = useAuth();
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  // A burst of messages should cause one refetch, not one per message.
  const soon = (name: string, run: () => void) => {
    clearTimeout(timers.current[name]);
    timers.current[name] = setTimeout(run, REFETCH_DELAY_MS);
  };
  useEffect(() => () => Object.values(timers.current).forEach(clearTimeout), []);

  useSocketEvent<{ sessionId: string; message: Message }>("message_received", ({ sessionId, message }) => {
    if (isStarter) return;

    queryClient.setQueryData(queryKeys.messages(sessionId), (old: any) => applyMessageToChat(old, message));

    let found = false;
    queryClient.setQueryData(queryKeys.sessions, (old: any) => {
      const result = applyMessageToSessions(old, sessionId, message);
      found = result.found;
      return result.data;
    });
    // A conversation we have not loaded yet: fetch the list to pick it up.
    if (!found) soon("sessions", () => queryClient.invalidateQueries({ queryKey: queryKeys.sessions }));

    soon("usage", () => void refreshUsage());
  });

  useSocketEvent<{ sessionId: string; status: ChatStatus }>("session_updated", ({ sessionId, status }) => {
    if (isStarter) return;
    queryClient.setQueryData(queryKeys.sessions, (old: any) => applyStatusToSessions(old, sessionId, status));
    queryClient.setQueryData(queryKeys.messages(sessionId), (old: any) => applyStatusToChat(old, status));
  });
}
