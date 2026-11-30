import { useEffect, useRef } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Inbox } from "lucide-react";
import { EmptyState, ErrorState, Skeleton, SkeletonGroup } from "../ui";
import { SessionRow } from "./SessionRow";
import type { SessionListRow } from "./inboxUtils";

interface SessionListProps {
  rows: SessionListRow[];
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  /** True when filters are active, so an empty list means "no match" rather than "no chats". */
  filtered: boolean;
  onClearFilters: () => void;
  selectedId: string | null;
  readMap: Record<string, string>;
  onSelect: (id: string) => void;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
}

const HEADER_HEIGHT = 34;
const ROW_HEIGHT = 88;

export function SessionList(props: SessionListProps) {
  const { rows, loading, error, filtered, selectedId, readMap, hasMore, loadingMore, onLoadMore } = props;
  const scrollRef = useRef<HTMLDivElement>(null);

  // Only the rows in view (plus a few) are in the DOM, so thousands of chats stay cheap.
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (i) => (rows[i].kind === "header" ? HEADER_HEIGHT : ROW_HEIGHT),
    getItemKey: (i) => rows[i].key,
    overscan: 8,
  });
  const items = virtualizer.getVirtualItems();

  // Pull the next page when the end of the list scrolls into view.
  const lastVisible = items[items.length - 1]?.index ?? -1;
  useEffect(() => {
    if (hasMore && !loadingMore && lastVisible >= rows.length - 5) onLoadMore();
  }, [hasMore, loadingMore, lastVisible, rows.length, onLoadMore]);

  if (loading) {
    return (
      <div className="dash-sessions-scroll">
        <SkeletonGroup label="Loading conversations" className="dash-skeleton-stack dash-skeleton-pad">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="dash-skeleton-row">
              <Skeleton width={32} height={32} circle />
              <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 8 }}>
                <Skeleton width="45%" height={13} />
                <Skeleton width="80%" height={11} />
              </div>
            </div>
          ))}
        </SkeletonGroup>
      </div>
    );
  }

  if (error) {
    return (
      <div className="dash-sessions-scroll">
        <ErrorState title="Could not load conversations" error={error} onRetry={props.onRetry} />
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div className="dash-sessions-scroll">
        <EmptyState
          icon={Inbox}
          title={filtered ? "No matches" : "No conversations yet"}
          description={
            filtered
              ? "No conversations match your search or filters."
              : "Conversations will appear here once customers message your page."
          }
          action={
            filtered ? (
              <button type="button" className="btn btn-ghost btn-sm" onClick={props.onClearFilters}>
                Clear filters
              </button>
            ) : undefined
          }
        />
      </div>
    );
  }

  return (
    <div className="dash-sessions-scroll" ref={scrollRef}>
      <div style={{ height: virtualizer.getTotalSize(), position: "relative", width: "100%" }}>
        {items.map((item) => {
          const row = rows[item.index];
          return (
            <div
              key={item.key}
              data-index={item.index}
              ref={virtualizer.measureElement}
              style={{ position: "absolute", top: 0, left: 0, width: "100%", transform: `translateY(${item.start}px)` }}
            >
              {row.kind === "header" ? (
                <div
                  style={{
                    padding: "0.55rem 1.15rem",
                    background: "var(--overlay-xs)",
                    borderBottom: "1px solid var(--line)",
                    color: "var(--muted)",
                    fontSize: "0.72rem",
                    fontWeight: 600,
                    textTransform: "uppercase",
                    letterSpacing: "0.04em",
                  }}
                >
                  {row.pageName} ({row.count})
                </div>
              ) : (
                <SessionRow
                  session={row.session}
                  selected={selectedId === row.session.id}
                  unread={
                    selectedId !== row.session.id &&
                    (!readMap[row.session.id] ||
                      new Date(row.session.lastActivity).getTime() > new Date(readMap[row.session.id]).getTime())
                  }
                  onSelect={props.onSelect}
                />
              )}
            </div>
          );
        })}
      </div>
      {loadingMore && <p style={{ textAlign: "center", color: "var(--muted)", fontSize: "0.8rem", padding: "0.75rem" }}>Loading older conversations...</p>}
    </div>
  );
}
