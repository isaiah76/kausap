import { useEffect, useState } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { User, Globe, CreditCard, Users, Lock } from "lucide-react";
import { useAuth } from "../../../context/AuthContext";
import { useToast } from "../../../context/ToastContext";
import type { DashboardSearch } from "../../../router";
import { AccountSection } from "../settings/AccountSection";
import { PagesSection } from "../settings/PagesSection";
import { TeamSection } from "../settings/TeamSection";
import { BillingSection } from "../settings/BillingSection";

type SectionId = "account" | "pages" | "team" | "billing";

const SETTINGS_SECTIONS = [
  { id: "account", label: "Account", icon: User },
  { id: "pages", label: "Pages", icon: Globe, gated: true },
  { id: "team", label: "Team", icon: Users, gated: true },
  { id: "billing", label: "Plan & Billing", icon: CreditCard },
] as const;

export function SettingsTab() {
  const { isStarter, refreshUsage } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const { billing } = useSearch({ strict: false }) as DashboardSearch;
  const [activeSubTab, setActiveSubTab] = useState<SectionId>(billing ? "billing" : "account");

  // Back from Stripe: ?billing=success|cancelled. The plan changes via a webhook, so poll briefly.
  useEffect(() => {
    if (!billing) return;

    let pollId: ReturnType<typeof setInterval> | undefined;

    if (billing === "success") {
      toast.success("Payment received! Your plan is being upgraded, this can take a few seconds.");
      let attempts = 0;
      pollId = setInterval(() => {
        attempts += 1;
        refreshUsage();
        if (attempts >= 5) clearInterval(pollId);
      }, 2000);
    } else if (billing === "cancelled") {
      toast.info("Checkout cancelled, you haven't been charged.");
    }

    navigate({ to: ".", search: (prev) => ({ ...prev, billing: undefined }), replace: true });

    return () => {
      if (pollId) clearInterval(pollId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const goToBilling = () => setActiveSubTab("billing");

  return (
    <div className="dash-settings-layout">
      <div className="dash-settings-nav">
        <nav className="dash-settings-nav-list">
          {SETTINGS_SECTIONS.map((section) => (
            <button
              key={section.id}
              type="button"
              className={`dash-nav-btn ${activeSubTab === section.id ? "active" : " "}`}
              onClick={() => setActiveSubTab(section.id)}
            >
              <section.icon size={16} />
              <span>{section.label}</span>
              {"gated" in section && section.gated && isStarter && (
                <Lock size={12} style={{ marginLeft: "auto", opacity: 0.5 }} />
              )}
            </button>
          ))}
        </nav>
      </div>

      <div className="dash-settings-content">
        {activeSubTab === "account" && <AccountSection />}
        {activeSubTab === "pages" && <PagesSection onUpgrade={goToBilling} />}
        {activeSubTab === "team" && <TeamSection onUpgrade={goToBilling} />}
        {activeSubTab === "billing" && <BillingSection />}
      </div>
    </div>
  );
}
