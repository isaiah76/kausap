import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Check, ArrowLeft, Loader2 } from "lucide-react";
import { LogoMark } from "../components/ui/LogoMark";
import { SplitReveal } from "../components/ui/SplitReveal";
import { PRICING_PLANS } from "../data/content";
import { apiFetch } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { GrainOverlay } from "../components/ui/GrainOverlay";

export function PricingPage() {
  const { currentUser, usage } = useAuth();
  const navigate = useNavigate();
  const [loadingPlan, setLoadingPlan] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState("");

  const isPlanActive = (planId: string) => {
    if (!currentUser || !usage) return false;
    if (planId === "starter" && usage.plan === "STARTER") return true;
    if (planId === "pro" && usage.plan === "PRO") return true;
    return false;
  };

  const handlePlanAction = async (planId: string) => {
    setErrorMessage("");

    if (!currentUser) {
      navigate({ to: "/auth", search: { mode: "signup" } });
      return;
    }

    if (planId === "starter") {
      navigate({ to: "/dashboard" });
      return;
    }

    setLoadingPlan(planId);
    try {
      const data = await apiFetch("/billing/checkout", { method: "POST" });
      if (data.url) {
        window.location.href = data.url;
      }
    } catch (err) {
      setErrorMessage((err as Error).message || "Failed to initiate checkout.");
      setLoadingPlan(null);
    }
  };

  return (
    <div className="kausap-root">
      <GrainOverlay />
      <div className="pricing-page">
        <div className="pricing-bg-wrapper" aria-hidden="true">
          <img
            src="/pricing-bg.jpg"
            alt="Pricing Background"
            className="pricing-bg-img"
            loading="lazy"
            decoding="async"
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
          />
          <div className="pricing-bg-overlay" />
        </div>

        <div className="pricing-page-inner">
          <div className="container">
            <header className="pricing-page-header">
              <Link
                to="/"
                className="auth-back-btn"
                style={{ textDecoration: "none" }}
              >
                <ArrowLeft size={18} />
                <span>Back to home</span>
              </Link>

              <Link
                to="/"
                className="nav-logo"
                style={{ textDecoration: "none" }}
              >
                <LogoMark />
                <span>Kausap</span>
              </Link>
            </header>
          </div>

          <main className="pricing-page-container">
            <div className="pricing-page-head">
              <h1 className="pricing-page-title">
                <SplitReveal text="Pricing" />
              </h1>
            </div>

            {errorMessage && (
              <div
                className="dash-error-msg"
                style={{
                  maxWidth: 480,
                  margin: "0 auto 1.5rem",
                  textAlign: "center",
                }}
              >
                {errorMessage}
              </div>
            )}

            <div className="pricing-grid">
              {PRICING_PLANS.map((plan, idx) => {
                const active = isPlanActive(plan.id);
                const isLoading = loadingPlan === plan.id;

                return (
                  <div
                    key={plan.id}
                    className={`pricing-card ${
                      plan.popular ? "pricing-card-pro" : "pricing-card-glass"
                    } pricing-card-animate`}
                    style={{ animationDelay: `${idx * 160 + 200}ms` }}
                  >
                    {plan.popular && (
                      <div className="pricing-static-gradient-bg" aria-hidden="true" />
                    )}

                    <div className="pricing-card-content">
                      <div className="pricing-card-top">
                        <div className="pricing-price-wrap">
                          <span className="pricing-price">{plan.price}</span>
                          {plan.period && (
                            <span className="pricing-period">
                              /{plan.period}
                            </span>
                          )}
                        </div>
                        <h3 className="pricing-plan-name">{plan.name}</h3>
                        <p className="pricing-plan-desc">{plan.description}</p>
                      </div>

                      <ul className="pricing-features">
                        {plan.features.map((feature, i) => (
                          <li key={i}>
                            <Check size={16} className="pricing-check-icon" />
                            <span>{feature}</span>
                          </li>
                        ))}
                      </ul>

                      <div className="pricing-card-action">
                        <button
                          type="button"
                          disabled={active || isLoading}
                          className={`btn ${
                            plan.popular ? "btn-primary" : "btn-ghost"
                          }`}
                          onClick={() => handlePlanAction(plan.id)}
                          style={{
                            opacity: active ? 0.6 : 1,
                            cursor: active ? "default" : "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: "0.5rem",
                            width: "100%",
                          }}
                        >
                          {isLoading && (
                            <Loader2 size={16} className="animate-spin" />
                          )}
                          {active
                            ? "Current Plan"
                            : isLoading
                              ? "Opening Checkout..."
                              : !currentUser
                                ? plan.cta
                                : plan.id === "pro"
                                  ? "Upgrade to Pro"
                                  : "Active Free Tier"}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div style={{ marginTop: "2.5rem", textAlign: "center" }}>
              <Link
                to="/refund"
                style={{
                  color: "var(--muted)",
                  fontSize: "0.85rem",
                  textDecoration: "underline",
                  textUnderlineOffset: "3px",
                  transition: "color 0.2s ease",
                }}
                onMouseEnter={(e) => (e.currentTarget.style.color = "#ffffff")}
                onMouseLeave={(e) =>
                  (e.currentTarget.style.color = "var(--muted)")
                }
              >
                Refund Policy
              </Link>
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}
