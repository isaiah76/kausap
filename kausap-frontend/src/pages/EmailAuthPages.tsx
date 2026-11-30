import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import type { TokenSearch } from "../router";
import { ArrowLeft } from "lucide-react";
import { GrainOverlay } from "../components/ui/GrainOverlay";
import { apiFetch } from "../lib/api";
import { useAuth } from "../context/AuthContext";

function Shell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="kausap-root">
      <GrainOverlay />
      <div className="auth-split-wrapper">
        <div className="auth-form-side" style={{ width: "100%" }}>
          <div className="auth-form-top">
            <Link to="/auth" className="auth-back-btn" style={{ textDecoration: "none" }}>
              <ArrowLeft size={16} /> Back to log in
            </Link>
          </div>
          <div className="auth-card auth-card-split">
            <h1 className="auth-title">{title}</h1>
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await apiFetch("/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email }),
      });
      setSent(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Shell title="Reset your password">
      {sent ? (
        <div className="dash-error-msg">
          If an account with a password exists for {email}, a reset link is on its way. It
          expires in 1 hour. Accounts that sign in with Facebook have no password to reset.
        </div>
      ) : (
        <form className="auth-form" onSubmit={handleSubmit}>
          {error && <div className="dash-error-msg">{error}</div>}
          <label className="field">
            <span>Email</span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter your email"
              autoComplete="email"
              required
            />
          </label>
          <button
            type="submit"
            className="btn btn-primary btn-block btn-submit"
            disabled={loading}
          >
            {loading ? "Sending.." : "Send reset link"}
          </button>
        </form>
      )}
    </Shell>
  );
}

export function ResetPasswordPage() {
  const { token = "" } = useSearch({ strict: false }) as TokenSearch;
  const { logout } = useAuth();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (password.length < 8) return setError("Password must be at least 8 characters long");
    if (password !== confirm) return setError("Passwords do not match");

    setLoading(true);
    try {
      await apiFetch("/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({ token, password }),
      });
      logout(); // the reset ends every session, including a stale one in this browser
      setDone(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  if (!token) {
    return (
      <Shell title="Reset your password">
        <div className="dash-error-msg">
          This reset link is incomplete. <Link to="/forgot-password">Request a new one</Link>.
        </div>
      </Shell>
    );
  }

  return (
    <Shell title="Choose a new password">
      {done ? (
        <div className="dash-error-msg">
          Password updated. <Link to="/auth">Log in</Link> with your new password.
        </div>
      ) : (
        <form className="auth-form" onSubmit={handleSubmit}>
          {error && (
            <div className="dash-error-msg">
              {error} <Link to="/forgot-password">Request a new link</Link>
            </div>
          )}
          <label className="field">
            <span>New password</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              required
            />
          </label>
          <label className="field">
            <span>Confirm new password</span>
            <input
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              autoComplete="new-password"
              required
            />
          </label>
          <button
            type="submit"
            className="btn btn-primary btn-block btn-submit"
            disabled={loading}
          >
            {loading ? "Saving.." : "Update password"}
          </button>
        </form>
      )}
    </Shell>
  );
}

export function VerifyEmailPage() {
  const { token = "", invite } = useSearch({ strict: false }) as TokenSearch;
  const { currentUser, refreshUser } = useAuth();
  const [state, setState] = useState(token ? "working" : "error");
  const [message, setMessage] = useState(token ? "" : "This verification link is incomplete.");
  const started = useRef(false);

  useEffect(() => {
    // Tokens are single-use: React StrictMode's second effect run must not spend it again.
    if (!token || started.current) return;
    started.current = true;
    apiFetch("/auth/verify-email", { method: "POST", body: JSON.stringify({ token }) })
      .then(() => {
        setState("ok");
        if (currentUser) refreshUser();
      })
      .catch((err) => {
        setState("error");
        setMessage((err as Error).message);
      });
  }, [token, currentUser, refreshUser]);

  return (
    <Shell title="Verify your email">
      {state === "working" && <p>Verifying…</p>}
      {state === "ok" && (
        <div className="dash-error-msg">
          Your email is verified.{" "}
          {invite ? (
            <Link {...(currentUser ? { to: "/invite/$token", params: { token: invite } } : { to: "/auth", search: { invite } })}>
              {currentUser ? "Continue to your team invite" : "Log in to join your team"}
            </Link>
          ) : (
            <Link to={currentUser ? "/dashboard" : "/auth"}>
              {currentUser ? "Go to the dashboard" : "Log in"}
            </Link>
          )}
          .
        </div>
      )}
      {state === "error" && (
        <div className="dash-error-msg">
          {message} Log in to request a new link.
        </div>
      )}
    </Shell>
  );
}

// /login-link             -> ask for a sign-in link by email (Facebook-only accounts have no password)
// /login-link?token=...   -> spend the emailed link and sign in
export function LoginLinkPage() {
  const { token = "" } = useSearch({ strict: false }) as TokenSearch;
  const navigate = useNavigate();
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    // Single-use token: StrictMode's second effect run must not spend it again.
    if (!token || started.current) return;
    started.current = true;
    apiFetch("/auth/login-link/verify", { method: "POST", body: JSON.stringify({ token }) })
      .then((data) => {
        login(data.user);
        navigate({ to: "/dashboard", replace: true });
      })
      .catch((err) => setError((err as Error).message));
  }, [token, login, navigate]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await apiFetch("/auth/login-link", { method: "POST", body: JSON.stringify({ email }) });
      setSent(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  if (token) {
    return (
      <Shell title="Signing you in">
        {error ? (
          <div className="dash-error-msg">
            {error} <Link to="/login-link">Request a new link</Link>
          </div>
        ) : (
          <p>One moment…</p>
        )}
      </Shell>
    );
  }

  return (
    <Shell title="Email me a sign-in link">
      {sent ? (
        <div className="dash-error-msg">
          If {email} belongs to an account that signs in with Facebook, a one-time link is on
          its way. It expires in 15 minutes.
        </div>
      ) : (
        <form className="auth-form" onSubmit={handleSubmit}>
          {error && <div className="dash-error-msg">{error}</div>}
          <label className="field">
            <span>Email</span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter your email"
              autoComplete="email"
              required
            />
          </label>
          <button type="submit" className="btn btn-primary btn-block btn-submit" disabled={loading}>
            {loading ? "Sending.." : "Send sign-in link"}
          </button>
        </form>
      )}
    </Shell>
  );
}
