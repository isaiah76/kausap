import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Search, X } from "lucide-react";
import { apiFetch } from "../../../lib/api";
import { useAuth } from "../../../context/AuthContext";
import { useToast } from "../../../context/ToastContext";
import { useConfirm } from "../../../context/ConfirmContext";
import { flattenMessages, useMessages, useSessions } from "../../../lib/queries";
import { queryKeys } from "../../../lib/queryKeys";
import {
  applyMessageToChat,
  applyMessageToSessions,
  applyStatusToChat,
  applyStatusToSessions,
  removeSession,
  replaceChatMessage,
  updateChatMessage,
} from "../../../lib/inboxCache";
import { useDebouncedValue } from "../../../hooks/useDebouncedValue";
import { useIdempotentMutation } from "../../../hooks/useIdempotentMutation";
import { useReadTimestamps } from "../../../hooks/useReadTimestamps";
import { LockedOverlay } from "../LockedOverlay";
import { CustomSelect, ErrorState } from "../ui";
import { SessionList } from "../inbox/SessionList";
import { MessageList } from "../inbox/MessageList";
import { ChatHeader } from "../inbox/ChatHeader";
import { Composer } from "../inbox/Composer";
import {
  LAST_SESSION_KEY,
  buildRows,
  filterSessions,
  getReadTimestamps,
  markSessionReadInStorage,
} from "../inbox/inboxUtils";
import type { ChatStatus, Message } from "../../../types/api";

interface SendVars {
  sessionId: string;
  tempId: string;
  text: string;
  image: File | null;
}

export function InboxTab() {
  const { isStarter } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const queryClient = useQueryClient();

  const sessionsQuery = useSessions({ enabled: !isStarter });
  const sessions = useMemo(() => sessionsQuery.data?.pages.flat() ?? [], [sessionsQuery.data]);

  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [lastReadAt, setLastReadAt] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [filterPage, setFilterPage] = useState("ALL");
  const [filterStatus, setFilterStatus] = useState("ALL");
  const search = useDebouncedValue(searchQuery, 300);
  const readMap = useReadTimestamps();

  const select = useCallback((id: string | null) => {
    setSelectedSessionId(id);
    if (id) {
      localStorage.setItem(LAST_SESSION_KEY, id);
      // Captured before the chat is marked read, so "New Messages" can be placed.
      setLastReadAt(getReadTimestamps()[id] ?? null);
    }
  }, []);

  // Open the last conversation, or the newest. On phones the list comes first.
  useEffect(() => {
    if (selectedSessionId || sessions.length === 0 || window.innerWidth <= 768) return;
    const saved = localStorage.getItem(LAST_SESSION_KEY);
    select(sessions.find((s) => s.id === saved)?.id ?? sessions[0].id);
  }, [sessions, selectedSessionId, select]);

  const chatQuery = useMessages(selectedSessionId);
  const messages = useMemo(() => flattenMessages(chatQuery.data?.pages), [chatQuery.data]);
  const selectedSession = sessions.find((s) => s.id === selectedSessionId);
  const chat = chatQuery.data?.pages[0] ?? selectedSession;

  const latestId = messages[messages.length - 1]?.id;
  useEffect(() => {
    if (selectedSessionId && latestId) markSessionReadInStorage(selectedSessionId);
  }, [selectedSessionId, latestId]);

  const firstUnreadIndex = useMemo(() => {
    if (!lastReadAt) return -1;
    const readDate = new Date(lastReadAt).getTime();
    return messages.findIndex((m) => m.sender === "USER" && new Date(m.createdAt).getTime() > readDate);
  }, [messages, lastReadAt]);

  const pageOptions = useMemo(() => {
    const map = new Map<string, string>();
    sessions.forEach((s) => {
      const id = s.page?.pageId || s.pageId;
      if (id && !map.has(id)) map.set(id, s.page?.pageName || "Facebook Page");
    });
    return Array.from(map, ([value, label]) => ({ value, label }));
  }, [sessions]);

  const filtersActive = Boolean(search.trim()) || filterPage !== "ALL" || filterStatus !== "ALL";
  const rows = useMemo(
    () => buildRows(filterSessions(sessions, { query: search, pageId: filterPage, status: filterStatus })),
    [sessions, search, filterPage, filterStatus],
  );
  const clearFilters = useCallback(() => {
    setSearchQuery("");
    setFilterPage("ALL");
    setFilterStatus("ALL");
  }, []);

  const { fetchNextPage, hasNextPage, isFetchingNextPage } = sessionsQuery;
  const loadMoreSessions = useCallback(() => void fetchNextPage(), [fetchNextPage]);
  const { fetchNextPage: fetchOlder, hasNextPage: hasOlder, isFetchingNextPage: loadingOlder } = chatQuery;
  const loadOlderMessages = useCallback(() => void fetchOlder(), [fetchOlder]);

  // Takeover / resume: the status flips at once and is restored if the server refuses.
  const toggleStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: ChatStatus }) =>
      apiFetch(`/inbox/sessions/${id}/${status === "HUMAN_HANDOFF" ? "takeover" : "resume"}`, { method: "POST" }),
    onMutate: async ({ id, status }) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.sessions });
      await queryClient.cancelQueries({ queryKey: queryKeys.messages(id) });
      const previous = {
        sessions: queryClient.getQueryData(queryKeys.sessions),
        chat: queryClient.getQueryData(queryKeys.messages(id)),
      };
      queryClient.setQueryData(queryKeys.sessions, (old: any) => applyStatusToSessions(old, id, status));
      queryClient.setQueryData(queryKeys.messages(id), (old: any) => applyStatusToChat(old, status));
      return previous;
    },
    onError: (err, { id }, previous) => {
      if (previous?.sessions) queryClient.setQueryData(queryKeys.sessions, previous.sessions);
      if (previous?.chat) queryClient.setQueryData(queryKeys.messages(id), previous.chat);
      toast.error(err.message);
    },
  });

  const deleteChat = useMutation({
    mutationFn: (id: string) => apiFetch(`/inbox/sessions/${id}`, { method: "DELETE" }),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.sessions });
      const previous = queryClient.getQueryData(queryKeys.sessions);
      queryClient.setQueryData(queryKeys.sessions, (old: any) => removeSession(old, id));
      return { previous };
    },
    onSuccess: (_data, id) => {
      toast.success("Conversation deleted.");
      queryClient.removeQueries({ queryKey: queryKeys.messages(id) });
    },
    onError: (err, _id, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(queryKeys.sessions, ctx.previous);
      toast.error(err.message || "Failed to delete conversation.");
    },
  });

  const handleToggleStatus = () => {
    if (!chat || !selectedSessionId) return;
    toggleStatus.mutate({
      id: selectedSessionId,
      status: chat.status === "HUMAN_HANDOFF" ? "BOT_ACTIVE" : "HUMAN_HANDOFF",
    });
  };

  const handleDeleteChat = async () => {
    if (!selectedSessionId) return;
    const id = selectedSessionId;
    const ok = await confirm({
      title: "Delete conversation?",
      description: "All messages with this customer will be permanently deleted.",
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;

    localStorage.removeItem(LAST_SESSION_KEY);
    const next = sessions.find((s) => s.id !== id);
    deleteChat.mutate(id);
    select(window.innerWidth <= 768 ? null : (next?.id ?? null));
  };

  // What a failed send needs to be tried again, and the preview URLs of pending images.
  const failedSends = useRef(new Map<string, SendVars>());
  const blobUrls = useRef(new Map<string, string>());

  const sendReply = useIdempotentMutation<{ message: Message }, SendVars>({
    mutationFn: ({ sessionId, text, image }, idempotencyKey) => {
      const formData = new FormData();
      if (text) formData.append("text", text);
      if (image) formData.append("image", image);
      return apiFetch(`/inbox/sessions/${sessionId}/reply`, { method: "POST", body: formData, idempotencyKey });
    },
    onMutate: ({ sessionId, tempId, text, image }) => {
      let url = blobUrls.current.get(tempId) ?? null;
      if (image && !url) {
        url = URL.createObjectURL(image);
        blobUrls.current.set(tempId, url);
      }
      const temp: Message = {
        id: tempId,
        sessionId,
        mid: null,
        sender: "HUMAN_AGENT",
        text,
        attachmentUrl: url,
        createdAt: new Date().toISOString(),
        pending: true,
      };
      queryClient.setQueryData(queryKeys.messages(sessionId), (old: any) => applyMessageToChat(old, temp));
      queryClient.setQueryData(queryKeys.sessions, (old: any) => applyMessageToSessions(old, sessionId, temp).data);
      return undefined;
    },
    onSuccess: ({ message }, { sessionId, tempId }) => {
      // The socket may have delivered the saved message first, or a refetch may have dropped the temp one.
      queryClient.setQueryData(queryKeys.messages(sessionId), (old: any) =>
        applyMessageToChat(replaceChatMessage(old, tempId, message), message),
      );
      queryClient.setQueryData(queryKeys.sessions, (old: any) => applyMessageToSessions(old, sessionId, message).data);
      failedSends.current.delete(tempId);
      const url = blobUrls.current.get(tempId);
      if (url) URL.revokeObjectURL(url);
      blobUrls.current.delete(tempId);
    },
    onError: (err, vars) => {
      failedSends.current.set(vars.tempId, vars);
      queryClient.setQueryData(queryKeys.messages(vars.sessionId), (old: any) =>
        updateChatMessage(old, vars.tempId, { pending: false, failed: true }),
      );
      toast.error(err.message);
    },
  });

  const handleSend = ({ text, image }: { text: string; image: File | null }) => {
    if (!selectedSessionId) return;
    sendReply.mutate({ sessionId: selectedSessionId, tempId: `tmp-${crypto.randomUUID()}`, text, image });
  };

  const handleRetry = useCallback(
    (message: Message) => {
      const vars = failedSends.current.get(message.id);
      if (!vars) return;
      queryClient.setQueryData(queryKeys.messages(vars.sessionId), (old: any) =>
        updateChatMessage(old, message.id, { pending: true, failed: false }),
      );
      sendReply.mutate(vars);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [queryClient],
  );

  return (
    <div className={`dash-locked-container dash-locked-container-fill ${isStarter ? "is-locked" : ""}`}>
      {isStarter && (
        <LockedOverlay
          title="Live Inbox is locked"
          description="See live customer conversations from Facebook Messenger, take over as a human agent, and pause the AI when needed on the Pro plan."
          onUpgrade={() => navigate({ to: "/dashboard/settings" })}
        />
      )}

      <div
        className={`dash-inbox-view ${isStarter ? "dash-blurred" : ""} ${selectedSessionId ? "has-selected-chat" : ""}`}
        style={{ gap: 0, height: "100%" }}
      >
        {/* Left: conversations */}
        <div
          className="dash-inbox-list"
          style={{ borderRadius: "var(--radius-lg) 0 0 var(--radius-lg)", borderRight: "1px solid var(--line)" }}
        >
          <div
            style={{
              padding: "0.85rem 0.9rem",
              borderBottom: "1px solid var(--line)",
              display: "flex",
              flexDirection: "column",
              gap: "0.5rem",
              background: "var(--overlay-xs)",
            }}
          >
            <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
              <Search
                size={14}
                style={{ position: "absolute", left: "0.75rem", color: "var(--muted)", pointerEvents: "none" }}
              />
              <input
                type="text"
                placeholder="Search conversations..."
                aria-label="Search conversations"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{
                  width: "100%",
                  padding: "0.45rem 2rem 0.45rem 2.1rem",
                  background: "var(--overlay-sm)",
                  border: "1px solid var(--line)",
                  borderRadius: "var(--radius-sm)",
                  color: "var(--fg)",
                  fontSize: "0.82rem",
                  outline: "none",
                  fontFamily: "var(--sans)",
                }}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  style={{
                    position: "absolute",
                    right: "0.6rem",
                    background: "none",
                    border: "none",
                    color: "var(--muted)",
                    cursor: "pointer",
                    padding: 0,
                    display: "flex",
                    alignItems: "center",
                  }}
                  aria-label="Clear search"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            <div style={{ display: "flex", gap: "0.4rem" }}>
              <CustomSelect
                value={filterPage}
                onChange={setFilterPage}
                size="sm"
                fullWidth
                options={[{ value: "ALL", label: "All Pages" }, ...pageOptions]}
              />
              <CustomSelect
                value={filterStatus}
                onChange={setFilterStatus}
                size="sm"
                fullWidth
                options={[
                  { value: "ALL", label: "All Modes" },
                  { value: "BOT_ACTIVE", label: "AI Mode" },
                  { value: "HUMAN_HANDOFF", label: "Manual Mode" },
                ]}
              />
            </div>
          </div>

          <SessionList
            rows={rows}
            loading={!isStarter && sessionsQuery.isPending}
            error={sessionsQuery.isError ? sessionsQuery.error : null}
            onRetry={() => sessionsQuery.refetch()}
            filtered={filtersActive}
            onClearFilters={clearFilters}
            selectedId={selectedSessionId}
            readMap={readMap}
            onSelect={select}
            hasMore={!!hasNextPage}
            loadingMore={isFetchingNextPage}
            onLoadMore={loadMoreSessions}
          />
        </div>

        {/* Right: thread */}
        <div
          className="dash-inbox-thread"
          style={{ borderRadius: "0 var(--radius-lg) var(--radius-lg) 0", borderLeft: "none" }}
        >
          {selectedSessionId && chat ? (
            <>
              <ChatHeader
                session={chat}
                onBack={() => setSelectedSessionId(null)}
                onToggleStatus={handleToggleStatus}
                onDelete={handleDeleteChat}
              />

              {chatQuery.isError ? (
                <div className="dash-messages-body">
                  <ErrorState title="Could not load this conversation" error={chatQuery.error} onRetry={() => chatQuery.refetch()} />
                </div>
              ) : (
                <MessageList
                  key={`thread-${selectedSessionId}`}
                  messages={messages}
                  loading={chatQuery.isPending}
                  firstUnreadIndex={firstUnreadIndex}
                  hasMore={!!hasOlder}
                  loadingMore={loadingOlder}
                  onLoadMore={loadOlderMessages}
                  onRetry={handleRetry}
                />
              )}

              {chat.status === "HUMAN_HANDOFF" && (
                <div
                  style={{
                    background: "rgba(239, 68, 68, 0.12)",
                    color: "var(--danger)",
                    borderTop: "1px solid rgba(239, 68, 68, 0.25)",
                    padding: "0.5rem 1.25rem",
                    fontSize: "0.82rem",
                    fontWeight: 600,
                    textAlign: "center",
                    display: "flex",
                    justifyContent: "center",
                    alignItems: "center",
                    whiteSpace: "nowrap",
                  }}
                >
                  Disabled AI Messages
                </div>
              )}

              <Composer key={`composer-${selectedSessionId}`} onSend={handleSend} />
            </>
          ) : (
            <div className="dash-thread-empty">Select a conversation to view messages.</div>
          )}
        </div>
      </div>
    </div>
  );
}
