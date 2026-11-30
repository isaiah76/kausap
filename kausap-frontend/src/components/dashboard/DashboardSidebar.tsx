import { useEffect, useMemo, useState, useRef } from "react";
import { Link, useLocation } from "@tanstack/react-router";
import {
  LayoutDashboard,
  MessageSquare,
  Bot,
  Terminal,
  Settings,
  LogOut,
  Lock,
  ChevronDown,
  PanelLeft,
  PanelLeftClose,
  Menu,
  X,
} from "lucide-react";
import { LogoMark } from "../ui/LogoMark";
import { Avatar } from "./ui/Avatar";
import { ProgressBar } from "./ui/ProgressBar";
import { usePages, useAgent, useDocuments, useSessions } from "../../lib/queries";
import { computeLaunchSteps, countDone } from "../../lib/launchProgress";

const NAV_ITEMS = [
  {
    to: "/dashboard",
    label: "Overview",
    icon: LayoutDashboard,
    end: true,
    gated: true,
  },
  {
    to: "/dashboard/inbox",
    label: "Chats",
    icon: MessageSquare,
    gated: true,
  },
  { to: "/dashboard/agent", label: "AI Agent", icon: Bot, gated: true },
  { to: "/dashboard/playground", label: "Playground", icon: Terminal },
];

const SIDEBAR_COLLAPSED_KEY = "kausap_sidebar_collapsed";

function getReadTimestamps() {
  try {
    return JSON.parse(localStorage.getItem("kausap_read_timestamps") || "{}");
  } catch {
    return {};
  }
}

import type { User, Usage } from "../../types/api";

interface DashboardSidebarProps {
  user: User | null;
  usage: Usage | null;
  isStarter: boolean;
  onLogout: () => void;
  onOpenSettings: () => void;
}

export function DashboardSidebar({
  user,
  usage,
  isStarter,
  onLogout,
  onOpenSettings,
}: DashboardSidebarProps) {
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1",
  );
  const [menuOpen, setMenuOpen] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMobileDrawerOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (mobileDrawerOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [mobileDrawerOpen]);

  // The checklist and the unread dot are derived from the same cached queries the
  // tabs use, so they update the moment a tab saves something.
  const gate = { enabled: !isStarter };
  const { data: pages } = usePages(gate);
  const { data: agent } = useAgent(gate);
  const { data: documents } = useDocuments(gate);
  const guideStats = countDone(computeLaunchSteps({ pages, agent, documents, usage }));

  const { data: sessionPages } = useSessions(gate);
  const [readTick, setReadTick] = useState(0);
  useEffect(() => {
    const bump = () => setReadTick((n) => n + 1);
    window.addEventListener("kausap_unread_updated", bump);
    return () => window.removeEventListener("kausap_unread_updated", bump);
  }, []);
  const hasUnread = useMemo(() => {
    const readMap = getReadTimestamps();
    return (sessionPages?.pages.flat() ?? []).some((session) => {
      const lastRead = readMap[session.id];
      return !lastRead || new Date(session.lastActivity).getTime() > new Date(lastRead).getTime();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionPages, readTick]);

  useEffect(() => {
    if (!menuOpen) return;
    const handleClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [menuOpen]);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? "1" : "0");
      return next;
    });
  };

  const isGuideComplete = guideStats.completed >= guideStats.total;
  const guidePercent = Math.round(
    (guideStats.completed / guideStats.total) * 100,
  );

  const planLabel = isStarter ? "FREE" : "PRO";

  return (
    <>
      {/* Mobile Top Header Bar (visible on screens <= 900px) */}
      <header className="dash-mobile-bar">
        <Link to="/" className="dash-brand" title="Return to home">
          <LogoMark />
          <span>Kausap</span>
        </Link>

        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          {hasUnread && !isStarter && (
            <Link
              to="/dashboard/inbox"
              style={{
                position: "relative",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                color: "var(--fg)",
                padding: "0.45rem",
                borderRadius: "var(--radius-sm)",
              }}
              title="Unread messages"
            >
              <MessageSquare size={19} />
              <span
                style={{
                  position: "absolute",
                  top: "4px",
                  right: "4px",
                  width: "8px",
                  height: "8px",
                  borderRadius: "50%",
                  backgroundColor: "var(--success, #22c55e)",
                }}
              />
            </Link>
          )}

          <button
            type="button"
            className="dash-mobile-burger"
            onClick={() => setMobileDrawerOpen((v) => !v)}
            aria-label="Toggle navigation menu"
          >
            {mobileDrawerOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </header>

      {/* Mobile Drawer Overlay Backdrop */}
      {mobileDrawerOpen && (
        <div
          className="dash-mobile-backdrop"
          onClick={() => setMobileDrawerOpen(false)}
        />
      )}

      {/* Mobile Navigation Drawer */}
      <aside
        className={`dash-mobile-drawer ${mobileDrawerOpen ? "open" : ""}`}
        aria-hidden={!mobileDrawerOpen}
      >
        <div className="dash-mobile-drawer-header">
          <Link
            to="/"
            className="dash-brand"
            onClick={() => setMobileDrawerOpen(false)}
          >
            <LogoMark />
            <span>Kausap</span>
          </Link>
          <button
            type="button"
            className="dash-mobile-close"
            onClick={() => setMobileDrawerOpen(false)}
            aria-label="Close navigation"
          >
            <X size={20} />
          </button>
        </div>

        <nav className="dash-nav" style={{ flex: 1, padding: "0 0.25rem" }}>
          {NAV_ITEMS.map(({ to, label, icon: Icon, end, gated }) => {
            const isInbox = to === "/dashboard/inbox";
            const showGreenDot = isInbox && hasUnread && !isStarter;

            return (
              <Link
                key={to}
                to={to}
                activeOptions={{ exact: end }}
                activeProps={{ className: "dash-nav-btn active" }}
                inactiveProps={{ className: "dash-nav-btn" }}
                onClick={() => setMobileDrawerOpen(false)}
                style={{ position: "relative" }}
              >
                <Icon size={19} />
                <span>{label}</span>

                {showGreenDot && (
                  <span
                    style={{
                      marginLeft: "auto",
                      width: "8px",
                      height: "8px",
                      borderRadius: "50%",
                      backgroundColor: "var(--success, #22c55e)",
                      flexShrink: 0,
                    }}
                  />
                )}

                {gated && isStarter && (
                  <Lock
                    size={13}
                    className="dash-nav-lock"
                    style={{ marginLeft: "auto" }}
                  />
                )}
              </Link>
            );
          })}
        </nav>

        <div
          className="dash-sidebar-bottom"
          style={{
            borderTop: "1px solid var(--line)",
            paddingTop: "1rem",
            marginTop: "auto",
          }}
        >
          {!isStarter && !isGuideComplete && (
            <Link
              to="/dashboard/guide"
              onClick={() => setMobileDrawerOpen(false)}
              className="dash-sidebar-usage"
              style={{
                textDecoration: "none",
                display: "block",
                cursor: "pointer",
                marginBottom: "0.75rem",
              }}
            >
              <div className="dash-usage-top">
                <span className="dash-usage-label">Launch Checklist</span>
                <span
                  className="dash-usage-count"
                  style={{
                    color: "var(--success)",
                    fontWeight: 600,
                  }}
                >
                  {guideStats.completed}/{guideStats.total}
                </span>
              </div>
              <ProgressBar percent={guidePercent} tone="success" />
            </Link>
          )}

          {/* User profile card & actions */}
          <div
            style={{
              padding: "0.75rem",
              borderRadius: "var(--radius-md)",
              background: "var(--overlay-xs)",
              border: "1px solid var(--line)",
              display: "flex",
              flexDirection: "column",
              gap: "0.75rem",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "0.75rem",
              }}
            >
              <Avatar name={user?.name} size={36} />
              <div style={{ minWidth: 0, flex: 1, overflow: "hidden" }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "0.5rem",
                  }}
                >
                  <span
                    style={{
                      fontSize: "0.9rem",
                      fontWeight: 600,
                      color: "var(--fg)",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {user?.name || "Account"}
                  </span>
                  <span
                    style={{
                      fontSize: "0.65rem",
                      fontWeight: 600,
                      letterSpacing: "0.04em",
                      padding: "0.15rem 0.4rem",
                      borderRadius: "4px",
                      background: isStarter
                        ? "var(--overlay-md)"
                        : "rgba(34, 197, 94, 0.15)",
                      color: isStarter ? "var(--muted)" : "var(--success)",
                    }}
                  >
                    {planLabel}
                  </span>
                </div>
                <span
                  style={{
                    fontSize: "0.78rem",
                    color: "var(--muted)",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    display: "block",
                  }}
                >
                  {user?.email}
                </span>
              </div>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: "0.5rem",
                marginTop: "0.25rem",
              }}
            >
              <button
                type="button"
                className="btn btn-outline btn-sm"
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "0.4rem",
                  fontSize: "0.82rem",
                  padding: "0.45rem",
                }}
                onClick={() => {
                  setMobileDrawerOpen(false);
                  onOpenSettings?.();
                }}
              >
                <Settings size={14} /> Settings
              </button>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "0.4rem",
                  fontSize: "0.82rem",
                  padding: "0.45rem",
                  color: "var(--danger)",
                  borderColor: "rgba(239, 68, 68, 0.25)",
                }}
                onClick={() => {
                  setMobileDrawerOpen(false);
                  onLogout?.();
                }}
              >
                <LogOut size={14} /> Log out
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Desktop Sidebar (visible on screens > 900px) */}
      <aside
        className={`dash-sidebar ${collapsed ? "dash-sidebar-collapsed" : ""}`}
      >
      <div className="dash-sidebar-top">
        <div className="dash-sidebar-head">
          <Link to="/" className="dash-brand" title="Return to home">
            <LogoMark />
            {!collapsed && <span>Kausap</span>}
          </Link>
          <button
            type="button"
            className="dash-sidebar-toggle"
            onClick={toggleCollapsed}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <PanelLeft size={18} /> : <PanelLeftClose size={16} />}
          </button>
        </div>

        <nav className="dash-nav">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end, gated }) => {
            const isInbox = to === "/dashboard/inbox";
            const showGreenDot = isInbox && hasUnread && !isStarter;

            return (
              <Link
                key={to}
                to={to}
                activeOptions={{ exact: end }}
                activeProps={{ className: "dash-nav-btn active" }}
                inactiveProps={{ className: "dash-nav-btn" }}
                title={collapsed ? label : undefined}
                style={{ position: "relative" }}
              >
                <Icon size={collapsed ? 22 : 18} />
                {!collapsed && <span>{label}</span>}

                {showGreenDot && !collapsed && (
                  <span
                    style={{
                      marginLeft: "auto",
                      width: "8px",
                      height: "8px",
                      borderRadius: "50%",
                      backgroundColor: "var(--success, #22c55e)",
                      flexShrink: 0,
                    }}
                  />
                )}

                {showGreenDot && collapsed && (
                  <span
                    style={{
                      position: "absolute",
                      top: "8px",
                      right: "8px",
                      width: "8px",
                      height: "8px",
                      borderRadius: "50%",
                      backgroundColor: "var(--success, #22c55e)",
                    }}
                  />
                )}

                {gated && isStarter && (
                  <Lock size={collapsed ? 11 : 13} className="dash-nav-lock" />
                )}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="dash-sidebar-bottom">
        {!isStarter && !collapsed && !isGuideComplete && (
          <Link
            to="/dashboard/guide"
            className="dash-sidebar-usage"
            style={{
              textDecoration: "none",
              display: "block",
              cursor: "pointer",
            }}
          >
            <div className="dash-usage-top">
              <span className="dash-usage-label">Launch Checklist</span>
              <span
                className="dash-usage-count"
                style={{
                  color: "var(--success)",
                  fontWeight: 600,
                }}
              >
                {guideStats.completed}/{guideStats.total}
              </span>
            </div>
            <ProgressBar percent={guidePercent} tone="success" />
          </Link>
        )}

        <div className="dash-user-menu" ref={menuRef}>
          {menuOpen && (
            <div className="dash-user-popup">
              <div className="dash-user-popup-header">
                <Avatar name={user?.name} size={36} />
                <div
                  className="dash-user-popup-identity"
                  style={{ minWidth: 0, flex: 1, overflow: "hidden" }}
                >
                  <span
                    className="dash-user-popup-name"
                    style={{
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                      display: "block",
                    }}
                  >
                    {user?.name || "Account"}
                  </span>
                  <span
                    className="dash-user-popup-email"
                    style={{
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                      display: "block",
                    }}
                  >
                    {user?.email}
                  </span>
                </div>
              </div>
              <div className="dash-user-popup-divider" />
              <button
                type="button"
                className="dash-user-popup-item"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenSettings?.();
                }}
              >
                <Settings size={15} /> Settings
              </button>
              <button
                type="button"
                className="dash-user-popup-item danger"
                onClick={() => {
                  setMenuOpen(false);
                  onLogout?.();
                }}
              >
                <LogOut size={15} /> Log out
              </button>
            </div>
          )}

          <button
            type="button"
            className="dash-user-row dash-user-trigger"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            aria-haspopup="true"
            title={
              collapsed
                ? `${user?.name || "Account"} (${planLabel})`
                : undefined
            }
            style={{ minWidth: 0, width: "100%" }}
          >
            <Avatar name={user?.name} size={collapsed ? 36 : 34} />
            {!collapsed && (
              <>
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "flex-start",
                    flex: 1,
                    minWidth: 0,
                    overflow: "hidden",
                    textAlign: "left",
                  }}
                >
                  <span
                    className="dash-user-name"
                    style={{
                      lineHeight: 1.2,
                      width: "100%",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {user?.name || "Account"}
                  </span>
                  <span
                    style={{
                      fontSize: "0.54rem",
                      fontWeight: 400,
                      letterSpacing: "0.04em",
                      color: isStarter ? "var(--muted)" : "var(--muted)",
                    }}
                  >
                    {planLabel}
                  </span>{" "}
                </div>
                <ChevronDown
                  size={14}
                  className="dash-user-chevron"
                  style={{ flexShrink: 0, marginLeft: "0.25rem" }}
                />
              </>
            )}
          </button>
        </div>
      </div>
    </aside>
  </>
);
}
