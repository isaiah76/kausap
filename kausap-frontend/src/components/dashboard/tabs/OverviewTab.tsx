import { useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ArrowUpRight, ChevronDown, Check, MessageSquare, BarChart3 } from "lucide-react";
import { useAuth } from "../../../context/AuthContext";
import { useSessions } from "../../../lib/queries";
import { Card, StatCard, Avatar, Badge, CustomSelect, EmptyState, ErrorState, Skeleton, SkeletonGroup } from "../ui";
import { RingChart } from "../ui/Charts";
import { getUsagePercent } from "../../../lib/usage";
import { LockedOverlay } from "../LockedOverlay";

type Range = "day" | "week" | "month";

type HeatmapData =
  | { type: "day"; items: { label: string; count: number }[] }
  | {
      type: "week";
      items: { dayLabel: string; blocks: { blockLabel: string; count: number }[] }[];
      headers: string[];
    }
  | { type: "month"; items: { label: string; dayNum: number; count: number }[] };

function isSameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function formatRelativeTime(dateString?: string | null) {
  if (!dateString) return "Recently";
  const date = new Date(dateString);
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);

  if (diffSec < 60) return "Just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

export function OverviewTab() {
  const { usage, isStarter } = useAuth();
  const navigate = useNavigate();
  const sessionsQuery = useSessions({ enabled: !isStarter });
  // Live socket updates land in this cache (see useInboxLiveUpdates).
  const sessions = useMemo(() => sessionsQuery.data?.pages.flat() ?? [], [sessionsQuery.data]);
  const loading = !isStarter && sessionsQuery.isPending;

  const [convFilter, setConvFilter] = useState<Range>("week");
  const [heatmapFilter, setHeatmapFilter] = useState<Range>("week");

  const conversationSeries = useMemo((): { label: string; fullLabel?: string; value: number }[] => {
    const now = new Date();

    if (convFilter === "day") {
      return Array.from({ length: 12 }, (_, i) => {
        const hourStart = i * 2;
        const count = sessions.filter((s) => {
          if (!s.lastActivity) return false;
          const d = new Date(s.lastActivity);
          return (
            isSameDay(d, now) &&
            d.getHours() >= hourStart &&
            d.getHours() < hourStart + 2
          );
        }).length;
        return {
          label: `${hourStart.toString().padStart(2, "0")}:00`,
          value: count,
        };
      });
    }

    if (convFilter === "week") {
      const days = Array.from({ length: 7 }, (_, i) => {
        const d = new Date(now);
        d.setDate(d.getDate() - (6 - i));
        return d;
      });

      return days.map((day) => ({
        label: day.toLocaleDateString(undefined, { weekday: "short" }),
        value: sessions.filter(
          (s) => s.lastActivity && isSameDay(new Date(s.lastActivity), day),
        ).length,
      }));
    }

    return Array.from({ length: 30 }, (_, i) => {
      const d = new Date(now);
      d.setDate(d.getDate() - (29 - i));
      return {
        label: d.getDate().toString(),
        fullLabel: d.toLocaleDateString(undefined, {
          month: "short",
          day: "numeric",
        }),
        value: sessions.filter(
          (s) => s.lastActivity && isSameDay(new Date(s.lastActivity), d),
        ).length,
      };
    });
  }, [sessions, convFilter]);

  const maxConvValue = useMemo(
    () => Math.max(1, ...conversationSeries.map((d) => d.value)),
    [conversationSeries],
  );

  const today = new Date();
  const customersToday = sessions.filter(
    (s) => s.lastActivity && isSameDay(new Date(s.lastActivity), today),
  ).length;

  const totalMessages = usage?.messagesUsed || 0;
  const usagePercent = getUsagePercent(usage);
  const cycleEndDate = usage?.proExpiresAt
    ? new Date(usage.proExpiresAt)
    : usage?.cycleStartDate
      ? new Date(
          new Date(usage.cycleStartDate).getTime() + 30 * 24 * 3600 * 1000,
        )
      : null;

  const recentSessions = useMemo(() => {
    return [...sessions]
      .sort(
        (a, b) =>
          new Date(b.lastActivity || 0).getTime() -
          new Date(a.lastActivity || 0).getTime(),
      )
      .slice(0, 5);
  }, [sessions]);

  const heatmapData = useMemo((): HeatmapData => {
    const now = new Date();

    if (heatmapFilter === "day") {
      const hours = Array.from({ length: 24 }, (_, i) => {
        const count = sessions.filter((s) => {
          if (!s.lastActivity) return false;
          const d = new Date(s.lastActivity);
          return isSameDay(d, now) && d.getHours() === i;
        }).length;
        return {
          label: `${i.toString().padStart(2, "0")}:00`,
          count,
        };
      });
      return { type: "day", items: hours };
    }

    if (heatmapFilter === "week") {
      const blocks = ["12-6 AM", "6-12 PM", "12-6 PM", "6-12 AM"];
      const days = Array.from({ length: 7 }, (_, i) => {
        const d = new Date(now);
        d.setDate(d.getDate() - (6 - i));
        return d;
      });

      const grid = days.map((day) => {
        return {
          dayLabel: day.toLocaleDateString(undefined, { weekday: "short" }),
          blocks: blocks.map((bName, bIdx) => {
            const count = sessions.filter((s) => {
              if (!s.lastActivity) return false;
              const sDate = new Date(s.lastActivity);
              if (!isSameDay(sDate, day)) return false;
              const h = sDate.getHours();
              return Math.floor(h / 6) === bIdx;
            }).length;
            return { blockLabel: bName, count };
          }),
        };
      });
      return { type: "week", items: grid, headers: blocks };
    }

    const monthDays = Array.from({ length: 30 }, (_, i) => {
      const d = new Date(now);
      d.setDate(d.getDate() - (29 - i));
      const count = sessions.filter(
        (s) => s.lastActivity && isSameDay(new Date(s.lastActivity), d),
      ).length;
      return {
        label: d.toLocaleDateString(undefined, {
          month: "short",
          day: "numeric",
        }),
        dayNum: d.getDate(),
        count,
      };
    });
    return { type: "month", items: monthDays };
  }, [sessions, heatmapFilter]);

  const getHeatmapColor = (count?: number) => {
    if (!count || count === 0) return "var(--overlay-md)";
    if (count === 1) return "rgba(34, 197, 94, 0.35)";
    if (count <= 3) return "rgba(34, 197, 94, 0.6)";
    if (count <= 6) return "rgba(34, 197, 94, 0.85)";
    return "#22c55e";
  };

  return (
    <div className={`dash-locked-container ${isStarter ? "is-locked" : ""}`}>
      {isStarter && (
        <LockedOverlay
          title="Overview & Analytics is locked"
          description="Track daily conversation volume, message metrics, customer activity heatmaps, and live messenger history on the Pro plan."
          onUpgrade={() => navigate({ to: "/dashboard/settings" })}
        />
      )}

      <div className={`dash-view ${isStarter ? "dash-blurred" : ""}`}>
        {/* Top Stat Cards */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            gap: "1.25rem",
            marginBottom: "1.75rem",
          }}
        >
          <StatCard
            label="Total Messages"
            value={totalMessages.toLocaleString()}
          />
          <StatCard
            label="Customers Chatted"
            value={sessions.length.toString()}
          />
          <StatCard label="Chatted Today" value={customersToday.toString()} />
        </div>

        {/* Main Charts Row */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(0, 1.6fr) minmax(0, 1fr)",
            gap: "1.5rem",
            marginBottom: "1.5rem",
          }}
        >
          {/* Filterable Conversations Chart */}
          <Card style={{ height: "100%" }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "1rem",
                gap: "0.5rem",
                flexWrap: "wrap",
              }}
            >
              <h3
                style={{ color: "var(--fg)", fontSize: "1.05rem", margin: 0 }}
              >
                Conversations
              </h3>
              <CustomSelect<Range>
                value={convFilter}
                onChange={setConvFilter}
                align="right"
                options={[
                  { value: "day", label: "Per Day" },
                  { value: "week", label: "Per Week" },
                  { value: "month", label: "Per Month" },
                ]}
              />
            </div>

            {loading ? (
              <SkeletonGroup label="Loading conversation data" className="dash-skeleton-row">
                {[40, 70, 55, 90, 35, 65, 50].map((h, i) => (
                  <Skeleton key={i} height={`${h}%`} style={{ flex: 1, alignSelf: "flex-end", minHeight: 20 }} />
                ))}
              </SkeletonGroup>
            ) : sessionsQuery.isError ? (
              <ErrorState title="Could not load conversations" error={sessionsQuery.error} onRetry={() => sessionsQuery.refetch()} />
            ) : sessions.length === 0 ? (
              <EmptyState
                icon={BarChart3}
                title="No conversations yet"
                description="Once customers message your page, daily volume shows up here."
              />
            ) : (
              <div
                style={{
                  width: "100%",
                  height: "180px",
                  display: "flex",
                  alignItems: "flex-end",
                  gap: convFilter === "month" ? "3px" : "0.5rem",
                  paddingTop: "1rem",
                }}
              >
                {conversationSeries.map((item, idx) => {
                  const hasActivity = item.value > 0;
                  const heightPercent = hasActivity
                    ? Math.max(12, (item.value / maxConvValue) * 100)
                    : 0;
                  const showLabel =
                    convFilter !== "month" ||
                    idx % 5 === 0 ||
                    idx === conversationSeries.length - 1;

                  return (
                    <div
                      key={idx}
                      style={{
                        flex: 1,
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        height: "100%",
                        justifyContent: "flex-end",
                        gap: "0.4rem",
                      }}
                    >
                      <div
                        title={`${item.fullLabel || item.label}: ${item.value} chats`}
                        style={{
                          width: "100%",
                          maxWidth: convFilter === "month" ? "14px" : "32px",
                          height: hasActivity ? `${heightPercent}%` : "3px",
                          backgroundColor: hasActivity
                            ? "#22c55e"
                            : "var(--overlay-md)",
                          borderRadius: "3px 3px 0 0",
                          transition:
                            "height 0.25s ease, background-color 0.25s ease",
                        }}
                      />
                      <span
                        style={{
                          fontSize: "0.68rem",
                          color: hasActivity ? "var(--fg)" : "var(--muted)",
                          fontWeight: hasActivity ? 600 : 400,
                          visibility: showLabel ? "visible" : "hidden",
                        }}
                      >
                        {item.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          {/* Monthly AI Quota Ring */}
          <Card
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              textAlign: "center",
              gap: "0.75rem",
            }}
          >
            <div
              style={{
                alignSelf: "flex-start",
                width: "100%",
                textAlign: "left",
              }}
            >
              <h3
                style={{ color: "var(--fg)", fontSize: "1.05rem", margin: 0 }}
              >
                Monthly AI Quota
              </h3>
            </div>
            <RingChart
              percent={usagePercent}
              color="#22c55e"
              sublabel={`${(usage?.messagesUsed || 0).toLocaleString()} / ${(usage?.messageLimit || 0).toLocaleString()}`}
            />
            <div style={{ fontSize: "0.82rem", color: "var(--muted)" }}>
              {usage?.planName || "Starter"} plan
              {usage?.isPro && cycleEndDate ? (
                <>
                  {" "}
                  · resets{" "}
                  {cycleEndDate.toLocaleDateString(undefined, {
                    month: "short",
                    day: "numeric",
                  })}
                </>
              ) : null}
            </div>
          </Card>
        </div>

        {/* Activity Heatmap */}
        <Card style={{ marginBottom: "1.5rem" }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "1rem",
              flexWrap: "wrap",
              gap: "0.5rem",
            }}
          >
            <h3 style={{ color: "var(--fg)", fontSize: "1.05rem", margin: 0 }}>
              Activity Heatmap
            </h3>
            <CustomSelect<Range>
              value={heatmapFilter}
              onChange={setHeatmapFilter}
              align="right"
              options={[
                { value: "day", label: "Per Day" },
                { value: "week", label: "Per Week" },
                { value: "month", label: "Per Month" },
              ]}
            />
          </div>

          <div style={{ overflowX: "auto", WebkitOverflowScrolling: "touch", width: "100%", paddingBottom: "4px" }}>
            {/* Hourly View */}
            {heatmapData.type === "day" && (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(24, 1fr)",
                  gap: "4px",
                  minWidth: "480px",
                }}
              >
                {heatmapData.items.map((cell, idx) => (
                  <div
                    key={idx}
                    title={`${cell.label}: ${cell.count} conversations`}
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      gap: "3px",
                    }}
                  >
                    <div
                      style={{
                        width: "100%",
                        height: "22px",
                        backgroundColor: getHeatmapColor(cell.count),
                        borderRadius: "3px",
                      }}
                    />
                    <span style={{ fontSize: "0.62rem", color: "var(--muted)" }}>
                      {idx % 4 === 0 ? cell.label.split(":")[0] : ""}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* Compact Time Blocks View */}
            {heatmapData.type === "week" && (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "4px",
                  minWidth: "320px",
                }}
              >
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "36px repeat(4, 1fr)",
                    gap: "5px",
                    marginBottom: "2px",
                  }}
                >
                  <span />
                  {heatmapData.headers.map((h, i) => (
                    <span
                      key={i}
                      style={{
                        fontSize: "0.65rem",
                        color: "var(--muted-2)",
                        textAlign: "center",
                        fontWeight: 500,
                      }}
                    >
                      {h}
                    </span>
                  ))}
                </div>

                {heatmapData.items.map((row, rIdx) => (
                  <div
                    key={rIdx}
                    style={{
                      display: "grid",
                      gridTemplateColumns: "36px repeat(4, 1fr)",
                      alignItems: "center",
                      gap: "5px",
                    }}
                  >
                    <span style={{ fontSize: "0.72rem", color: "var(--muted)" }}>
                      {row.dayLabel}
                    </span>
                    {row.blocks.map((block, bIdx) => (
                      <div
                        key={bIdx}
                        title={`${row.dayLabel} (${block.blockLabel}): ${block.count} chats`}
                        style={{
                          height: "15px",
                          backgroundColor: getHeatmapColor(block.count),
                          borderRadius: "3px",
                        }}
                      />
                    ))}
                  </div>
                ))}
              </div>
            )}

            {/* Month View */}
            {heatmapData.type === "month" && (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(26px, 1fr))",
                  gap: "4px",
                  minWidth: "280px",
                }}
              >
                {heatmapData.items.map((cell, idx) => (
                  <div
                    key={idx}
                    title={`${cell.label}: ${cell.count} conversations`}
                    style={{
                      height: "22px",
                      backgroundColor: getHeatmapColor(cell.count),
                      borderRadius: "3px",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: "0.65rem",
                      color: cell.count > 0 ? "#ffffff" : "var(--muted-2)",
                      fontWeight: 500,
                    }}
                  >
                    {cell.dayNum}
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>

        {/* Recent Activity Feed */}
        <Card>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "1.25rem",
            }}
          >
            <h3 style={{ color: "var(--fg)", fontSize: "1.05rem", margin: 0 }}>
              Recent Activity
            </h3>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => navigate({ to: "/dashboard/inbox" })}
              style={{ fontSize: "0.8rem", padding: "0.35rem 0.65rem" }}
            >
              View All Chats <ArrowUpRight size={14} />
            </button>
          </div>

          {loading ? (
            <SkeletonGroup label="Loading recent chats">
              {[0, 1, 2].map((i) => (
                <div key={i} className="dash-skeleton-row">
                  <Skeleton width={34} height={34} circle />
                  <Skeleton width="40%" height={14} />
                </div>
              ))}
            </SkeletonGroup>
          ) : recentSessions.length === 0 ? (
            <EmptyState
              icon={MessageSquare}
              title="No recent conversations"
              description="Customer chats from your connected pages will appear here."
            />
          ) : (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "0.6rem",
              }}
            >
              {recentSessions.map((s) => (
                <div
                  key={s.id}
                  onClick={() => navigate({ to: "/dashboard/inbox" })}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "0.75rem 1rem",
                    background: "var(--overlay-sm)",
                    borderRadius: "8px",
                    cursor: "pointer",
                    transition: "background 0.15s ease",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "0.85rem",
                    }}
                  >
                    <Avatar
                      src={s.profilePic}
                      name={s.name || "Customer"}
                      size={34}
                    />
                    <div>
                      <div
                        style={{
                          color: "var(--fg)",
                          fontSize: "0.9rem",
                          fontWeight: 500,
                        }}
                      >
                        {s.name || "Anonymous Customer"}
                      </div>
                      <div
                        style={{ color: "var(--muted)", fontSize: "0.75rem" }}
                      >
                        {s.page?.pageName ? `${s.page.pageName} · ` : ""}
                        {formatRelativeTime(s.lastActivity)}
                      </div>
                    </div>
                  </div>

                  {s.status === "HUMAN_HANDOFF" && (
                    <Badge variant="danger">Human Handoff</Badge>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
