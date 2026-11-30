import { useEffect, useState } from "react";
import { Navigate, Outlet, useLocation, useNavigate, useSearch } from "@tanstack/react-router";
import { X } from "lucide-react";
import { GrainOverlay } from "../components/ui/GrainOverlay";
import { DashboardSidebar } from "../components/dashboard/DashboardSidebar";
import { DashboardProviders } from "../components/dashboard/DashboardProviders";
import { SettingsTab } from "../components/dashboard/tabs/SettingsTab";
import { useAuth } from "../context/AuthContext";
import { ThemeProvider, useTheme } from "../context/ThemeContext";
import { useInboxLiveUpdates } from "../hooks/useInboxLiveUpdates";
import type { DashboardSearch } from "../router";

// Lives inside DashboardProviders so it can use the socket.
function LiveUpdates() {
  useInboxLiveUpdates();
  return null;
}

function DashboardPageInner() {
  const { currentUser, usage, isStarter, logout } = useAuth();
  const { theme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const search = useSearch({ strict: false }) as DashboardSearch;
  const [settingsOpen, setSettingsOpen] = useState(false);

  const isLockedTab = isStarter && location.pathname !== "/dashboard/playground";

  // ?settings=1 opens the popup; the marker is dropped so a refresh does not reopen it.
  useEffect(() => {
    if (search.settings) {
      setSettingsOpen(true);
      navigate({ to: ".", search: (prev) => ({ ...prev, settings: undefined }), replace: true });
    }
  }, [search.settings, navigate]);

  const handleLogout = () => {
    logout();
    navigate({ to: "/" });
  };

  return (
    <div className="kausap-root" data-theme={theme}>
      <GrainOverlay />
      <DashboardProviders>
        <LiveUpdates />
        <div className="dash-container">
          <DashboardSidebar
            user={currentUser}
            usage={usage}
            isStarter={isStarter}
            onLogout={handleLogout}
            onOpenSettings={() => setSettingsOpen(true)}
          />
          <main key={location.pathname} className={`page-fade dash-content ${isLockedTab ? "dash-content-locked" : ""}`}>
            <Outlet />
          </main>
        </div>

        {settingsOpen && (
          <div
            className="dash-modal-backdrop"
            onClick={() => setSettingsOpen(false)}
          >
            <div
              className="dash-modal dash-settings-modal"
              role="dialog"
              aria-label="Settings"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Dedicated Top Header Bar */}
              <div className="dash-settings-header">
                <span className="dash-settings-header-title">Settings</span>
                <button
                  type="button"
                  className="dash-settings-close-btn"
                  onClick={() => setSettingsOpen(false)}
                  aria-label="Close settings"
                >
                  <X size={16} />
                </button>
              </div>

              <SettingsTab />
            </div>
          </div>
        )}
      </DashboardProviders>
    </div>
  );
}

export function DashboardPage() {
  const { currentUser, loading } = useAuth();
  if (loading) return null;
  if (!currentUser) return <Navigate to="/auth" search={{ mode: "login" }} replace />;

  return (
    <ThemeProvider>
      <DashboardPageInner />
    </ThemeProvider>
  );
}
