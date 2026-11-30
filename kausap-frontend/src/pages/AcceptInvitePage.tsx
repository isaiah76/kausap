import { useState, useEffect } from "react";
import { useParams, useNavigate, Link } from "@tanstack/react-router";
import { ArrowLeft, Users, CheckCircle2 } from "lucide-react";
import { LogoMark } from "../components/ui/LogoMark";
import { GrainOverlay } from "../components/ui/GrainOverlay";
import { apiFetch } from "../lib/api";
import { useAuth } from "../context/AuthContext";

export function AcceptInvitePage() {
  const { token } = useParams({ from: "/invite/$token" });
  const navigate = useNavigate();
  const { currentUser, login, logout } = useAuth();

  const [invite, setInvite] = useState<{ email: string; workspaceName: string; role: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [accepting, setAccepting] = useState(false);
  const [acceptError, setAcceptError] = useState("");
  const [accepted, setAccepted] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await apiFetch(`/team/invite/${token}`);
        if (!cancelled) setInvite(data);
      } catch (err) {
        if (!cancelled) setLoadError((err as Error).message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const emailMatches =
    currentUser &&
    invite &&
    currentUser.email?.toLowerCase() === invite.email?.toLowerCase();

  const handleAccept = async () => {
    setAccepting(true);
    setAcceptError("");
    try {
      const data = await apiFetch(`/team/invite/${token}/accept`, {
        method: "POST",
      });
      login(data.user);
      setAccepted(true);
      setTimeout(() => navigate({ to: "/dashboard" }), 900);
    } catch (err) {
      setAcceptError((err as Error).message);
      setAccepting(false);
    }
  };

  return (
    <div className="kausap-root">
      <GrainOverlay />
      <div className="auth-split-wrapper">
        <div className="auth-visual-side">
          <div className="auth-visual-bg" aria-hidden="true">
            <img
              src="/auth.png"
              alt="Authentication background"
              className="auth-visual-bg-img"
              decoding="async"
            />
            <div className="auth-visual-overlay" />
          </div>
          <div className="auth-visual-content">
            <Link
              to="/"
              className="auth-visual-brand"
              style={{ textDecoration: "none" }}
            >
              <LogoMark />
              <span>Kausap</span>
            </Link>
          </div>
        </div>

        <div className="auth-form-side">
          <div className="auth-form-top">
            <Link
              to="/"
              className="auth-back-btn"
              style={{ textDecoration: "none" }}
            >
              <ArrowLeft size={16} /> Back to home
            </Link>
          </div>

          <div className="auth-card auth-card-split">
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "0.6rem",
                marginBottom: "0.5rem",
              }}
            >
              <Users size={22} style={{ color: "var(--brand, #5227FF)" }} />
              <h1 className="auth-title" style={{ margin: 0 }}>
                Team invite
              </h1>
            </div>

            {loading && (
              <p style={{ color: "var(--muted)" }}>Loading invite...</p>
            )}

            {!loading && loadError && (
              <>
                <div className="dash-error-msg">{loadError}</div>
                <p style={{ color: "var(--muted)", fontSize: "0.9rem" }}>
                  Ask whoever invited you to send a new invite link.
                </p>
              </>
            )}

            {!loading && invite && !accepted && (
              <>
                <p style={{ color: "var(--muted)", marginBottom: "1.25rem" }}>
                  You've been invited to join{" "}
                  <strong style={{ color: "#fff" }}>
                    {invite.workspaceName}
                  </strong>{" "}
                  on Kausap as a{" "}
                  {invite.role === "OWNER" ? "co-owner" : "team member"}, for{" "}
                  <strong style={{ color: "#fff" }}>{invite.email}</strong>.
                </p>

                {acceptError && (
                  <div className="dash-error-msg">{acceptError}</div>
                )}

                {!currentUser && (
                  <div style={{ display: "flex", flexDirection: "column", gap: "0.6rem" }}>
                    <Link
                      to="/auth"
                      search={{ mode: "login", invite: token }}
                      className="btn btn-primary btn-block"
                      style={{ textDecoration: "none", textAlign: "center" }}
                    >
                      Log in with {invite.email}
                    </Link>
                    <Link
                      to="/auth"
                      search={{ mode: "signup", invite: token, email: invite.email }}
                      className="btn btn-ghost btn-block"
                      style={{ textDecoration: "none", textAlign: "center" }}
                    >
                      Create an account
                    </Link>
                  </div>
                )}

                {currentUser && emailMatches && (
                  <button
                    type="button"
                    className="btn btn-primary btn-block btn-submit"
                    disabled={accepting}
                    onClick={handleAccept}
                  >
                    {accepting
                      ? "Joining..."
                      : `Join ${invite.workspaceName}`}
                  </button>
                )}

                {currentUser && !emailMatches && (
                  <>
                    <p style={{ color: "var(--muted)", fontSize: "0.88rem" }}>
                      You're currently logged in as{" "}
                      <strong style={{ color: "#fff" }}>
                        {currentUser.email}
                      </strong>
                      . Log out and sign in with{" "}
                      <strong style={{ color: "#fff" }}>{invite.email}</strong>{" "}
                      to accept this invite.
                    </p>
                    <button
                      type="button"
                      className="btn btn-ghost btn-block"
                      onClick={logout}
                    >
                      Log out
                    </button>
                  </>
                )}
              </>
            )}

            {accepted && (
              <div style={{ textAlign: "center", padding: "1rem 0" }}>
                <CheckCircle2
                  size={32}
                  style={{ color: "var(--success, #22c55e)", marginBottom: "0.5rem" }}
                />
                <p style={{ color: "#fff" }}>
                  You're in! Taking you to your dashboard...
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
