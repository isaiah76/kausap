import { useCallback, useLayoutEffect, useRef, type UIEvent } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { MessageSquare } from "lucide-react";
import { EmptyState, Skeleton, SkeletonGroup } from "../ui";
import { MessageBubble } from "./MessageBubble";
import type { Message } from "../../../types/api";

interface MessageListProps {
  messages: Message[];
  loading: boolean;
  firstUnreadIndex: number;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  onRetry: (message: Message) => void;
}

const NEAR_EDGE_PX = 120;

/** Virtualized thread: sticks to the newest message and loads older ones when scrolled to the top. */
export function MessageList({ messages, loading, firstUnreadIndex, hasMore, loadingMore, onLoadMore, onRetry }: MessageListProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  // The oldest message before a load-older request, so the view can be put back after the prepend.
  const anchorId = useRef<string | null>(null);

  const virtualizer = useVirtualizer({
    count: messages.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 76,
    getItemKey: (i) => messages[i].id,
    overscan: 8,
  });

  const lastId = messages[messages.length - 1]?.id;
  useLayoutEffect(() => {
    if (anchorId.current && messages[0]?.id !== anchorId.current) {
      const idx = messages.findIndex((m) => m.id === anchorId.current);
      anchorId.current = null;
      if (idx > 0) virtualizer.scrollToIndex(idx, { align: "start" });
      return;
    }
    if (stickToBottom.current && messages.length) virtualizer.scrollToIndex(messages.length - 1, { align: "end" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages[0]?.id, lastId, messages.length]);

  const handleScroll = useCallback(
    (e: UIEvent<HTMLDivElement>) => {
      const el = e.currentTarget;
      stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_EDGE_PX;
      if (el.scrollTop < NEAR_EDGE_PX && hasMore && !loadingMore && messages.length) {
        anchorId.current = messages[0].id;
        onLoadMore();
      }
    },
    [hasMore, loadingMore, messages, onLoadMore],
  );

  if (loading) {
    return (
      <div className="dash-messages-body">
        <SkeletonGroup label="Loading messages">
          <Skeleton width="55%" height={44} style={{ borderRadius: 14 }} />
          <Skeleton width="40%" height={44} style={{ borderRadius: 14, alignSelf: "flex-end" }} />
          <Skeleton width="62%" height={60} style={{ borderRadius: 14 }} />
          <Skeleton width="35%" height={44} style={{ borderRadius: 14, alignSelf: "flex-end" }} />
        </SkeletonGroup>
      </div>
    );
  }

  if (messages.length === 0) {
    return (
      <div className="dash-messages-body">
        <EmptyState icon={MessageSquare} title="No messages yet" description="Messages in this conversation will show up here." />
      </div>
    );
  }

  return (
    <div className="dash-messages-body" ref={scrollRef} onScroll={handleScroll}>
      {loadingMore && <p style={{ textAlign: "center", color: "var(--muted)", fontSize: "0.8rem" }}>Loading earlier messages...</p>}
      <div style={{ height: virtualizer.getTotalSize(), position: "relative", width: "100%", flexShrink: 0 }}>
        {virtualizer.getVirtualItems().map((item) => (
          <div
            key={item.key}
            data-index={item.index}
            ref={virtualizer.measureElement}
            style={{ position: "absolute", top: 0, left: 0, width: "100%", transform: `translateY(${item.start}px)` }}
          >
            <div style={{ display: "flex", flexDirection: "column", paddingBottom: "1rem" }}>
              <MessageBubble message={messages[item.index]} firstUnread={item.index === firstUnreadIndex} onRetry={onRetry} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
