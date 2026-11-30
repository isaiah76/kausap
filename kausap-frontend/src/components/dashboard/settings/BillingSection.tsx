import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Check, Sparkles } from "lucide-react";
import { apiFetch } from "../../../lib/api";
import { useAuth } from "../../../context/AuthContext";
import { useToast } from "../../../context/ToastContext";
import { useConfirm } from "../../../context/ConfirmContext";
import { useIdempotentMutation } from "../../../hooks/useIdempotentMutation";
import { PRICING_PLANS } from "../../../data/content";
import { ProgressBar, StatCard } from "../ui";
import { getUsagePercent } from "../../../lib/usage";
import { formatDate } from "../../../lib/format";

export function BillingSection() {
  const { currentUser, usage, refreshUsage } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const isOwner = currentUser?.role === "OWNER";
  const ownerOnlyTitle = isOwner ? undefined : "Only the workspace owner can do this.";
  const usagePercent = getUsagePercent(usage);

  // Stays true after the request succeeds, until the browser leaves for Stripe.
  const [redirecting, setRedirecting] = useState(false);
  const checkout = useIdempotentMutation({
    mutationFn: (_: void, idempotencyKey) =>
      apiFetch<{ url?: string }>("/billing/checkout", { method: "POST", idempotencyKey }),
    onSuccess: (data) => {
      if (data.url) {
        setRedirecting(true);
        window.location.href = data.url;
      }
    },
    onError: (err) => toast.error(err.message),
  });
  const planUpdating = checkout.isPending || redirecting;
  const handleCheckout = () => checkout.mutate();

  const refund = useIdempotentMutation({
    mutationFn: (_: void, idempotencyKey) =>
      apiFetch<{ message?: string }>("/billing/refund", { method: "POST", idempotencyKey }),
    onSuccess: async (data) => {
      toast.success(data.message || "Refund requested.");
      await refreshUsage();
    },
    onError: (err) => toast.error(`Refund request failed: ${err.message}`),
  });

  const handleRequestRefund = async () => {
    const ok = await confirm({
      title: "Request a refund?",
      description: "Your plan downgrades to Free immediately under the 7-day guarantee.",
      confirmLabel: "Request refund",
      danger: true,
    });
    if (!ok) return;
    refund.mutate();
  };

  const cycleEndDate = usage?.proExpiresAt
    ? usage.proExpiresAt
    : usage
      ? new Date(new Date(usage.cycleStartDate).getTime() + 30 * 24 * 3600 * 1000)
      : null;

  const isPro = usage?.plan === "PRO";
  const activePlanCards = PRICING_PLANS.filter((plan) => (isPro ? plan.id === "pro" : plan.id === "starter"));

  return (
          <div>
            {usage && (
              <div className="dash-billing-summary">
                <div className="dash-stat-card">
                  <span className="dash-stat-label">Current subscription</span>
                  <span className="dash-stat-value">{usage.planName} plan</span>
                  {usage.plan === "PRO" && (
                    <span
                      style={{
                        fontSize: "0.76rem",
                        color: "var(--muted)",
                        fontWeight: 400,
                      }}
                    >
                      {usage.daysRemaining || 0} days left
                    </span>
                  )}
                </div>

                <div className="dash-stat-card">
                  <span className="dash-stat-label">Monthly AI usage</span>
                  <span className="dash-stat-value">
                    {usage.messagesUsed.toLocaleString()} /{" "}
                    {usage.messageLimit.toLocaleString()}
                  </span>
                  <ProgressBar
                    percent={usagePercent}
                    tone={usagePercent >= 90 ? "danger" : "brand"}
                  />
                </div>

                <StatCard
                  label="Cycle reset / expiry"
                  value={cycleEndDate ? formatDate(cycleEndDate) : "—"}
                />
              </div>
            )}

            <div style={{ width: "100%", marginBottom: "1rem" }}>
              {activePlanCards.map((plan) => (
                <div
                  key={plan.id}
                  className={`dash-plan-card ${isPro ? "pro" : "starter"}`}
                  style={{ width: "100%" }}
                >
                  <div className="dash-plan-header">
                    <div>
                      <h3 className="dash-plan-title">{plan.name}</h3>
                      <p className="dash-plan-desc">{plan.description}</p>
                    </div>
                    <div className="dash-plan-price-tag">
                      <span className="price">{plan.price}</span>
                      {plan.period && (
                        <span className="period">/{plan.period}</span>
                      )}
                    </div>
                  </div>

                  <ul className="dash-plan-features">
                    {plan.features.map((feature, i) => (
                      <li key={i}>
                        <Check size={15} />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>

                  {isPro ? (
                    <button
                      type="button"
                      className="btn btn-ghost dash-plan-cta"
                      disabled={true}
                    >
                      Active plan
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-primary dash-plan-cta"
                      disabled={planUpdating || !isOwner}
                      title={ownerOnlyTitle}
                      onClick={handleCheckout}
                    >
                      {planUpdating ? " " : "Upgrade to Pro"}
                    </button>
                  )}
                </div>
              ))}
            </div>

            {usage?.plan === "PRO" && (
              <div style={{ marginTop: "1rem", textAlign: "center" }}>
                <button
                  type="button"
                  onClick={handleRequestRefund}
                  disabled={!isOwner}
                  title={ownerOnlyTitle}
                  style={{
                    background: "none",
                    border: "none",
                    color: "var(--muted-2)",
                    fontSize: "0.8rem",
                    cursor: "pointer",
                    padding: "0.4rem 0.6rem",
                    transition: "color 0.2s ease",
                  }}
                  onMouseEnter={(e) =>
                    (e.currentTarget.style.color = "var(--danger)")
                  }
                  onMouseLeave={(e) =>
                    (e.currentTarget.style.color = "var(--muted-2)")
                  }
                >
                  Request Refund
                </button>
              </div>
            )}
          </div>
        
  );
}
