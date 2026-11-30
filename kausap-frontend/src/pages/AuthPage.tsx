import { useState, useEffect, type ChangeEvent, type FormEvent } from "react";
import { useNavigate, useSearch, Link } from "@tanstack/react-router";
import type { AuthSearch } from "../router";
import { ArrowLeft, Eye, EyeOff } from "lucide-react";
import { LogoMark } from "../components/ui/LogoMark";
import { SplitReveal } from "../components/ui/SplitReveal";
import { GrainOverlay } from "../components/ui/GrainOverlay";
import { apiFetch, type ApiError } from "../lib/api";
import { loginWithFacebook } from "../lib/facebookSdk";
import { useAuth } from "../context/AuthContext";

const FacebookIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" className="social-icon-img">
    <path
      fill="#1877F2"
      d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"
    />
  </svg>
);

const EMPTY_FORM = {
  name: "",
  email: "",
  password: "",
  confirmPassword: "",
};

export function AuthPage() {
  const search = useSearch({ strict: false }) as AuthSearch;
  const navigate = useNavigate();
  const { login } = useAuth();

  const mode = search.mode === "signup" ? "signup" : "login";
  const isSignup = mode === "signup";

  const [form, setForm] = useState(EMPTY_FORM);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState("");
  const [errorCode, setErrorCode] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);

  const inviteToken = search.invite;
  const goAfterLogin = () =>
    inviteToken
      ? navigate({ to: "/invite/$token", params: { token: inviteToken } })
      : navigate({ to: "/dashboard" });

  useEffect(() => {
    if (search.email) {
      setForm((f) => ({ ...f, email: search.email! }));
    }
  }, [search.email]);

  const update = (key: keyof typeof EMPTY_FORM) => (e: ChangeEvent<HTMLInputElement>) => {
    setForm((f) => ({ ...f, [key]: e.target.value }));
    if (error) setError("");
    if (errorCode) setErrorCode("");
  };

  const handleModeSwitch = (newMode: "login" | "signup") => {
    navigate({ to: "/auth", search: { mode: newMode } });
    setError("");
    setErrorCode("");
    setNotice("");
    setForm(EMPTY_FORM);
  };

  const handleFacebookLogin = async () => {
    setError("");
    setLoading(true);
    try {
      const auth = await loginWithFacebook();
      const data = await apiFetch("/auth/facebook", {
        method: "POST",
        body: JSON.stringify({ accessToken: auth.accessToken }),
      });

      login(data.user);
      goAfterLogin();
    } catch (err) {
      setError((err as Error).message || "Failed to sign in with Facebook");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");

    if (isSignup && form.password !== form.confirmPassword) {
      setError("Passwords do not match");
      return;
    }

    if (isSignup && form.password.length < 8) {
      setError("Password must be at least 8 characters long");
      return;
    }

    setLoading(true);

    const endpoint = isSignup ? "/auth/register" : "/auth/login";
    const payload = isSignup
      ? {
          name: form.name,
          email: form.email,
          password: form.password,
          ...(inviteToken && { inviteToken }),
        }
      : { email: form.email, password: form.password };

    try {
      const data = await apiFetch(endpoint, {
        method: "POST",
        body: JSON.stringify(payload),
      });

      if (data.requiresVerification) {
        // No session yet: the emailed link has to be opened first.
        setNotice(
          data.emailSent === false
            ? `Your account was created, but we couldn't send the verification email to ${data.email}. Log in to request a new one.`
            : `We sent a verification link to ${data.email}. Open it, then log in.`,
        );
        navigate({ to: "/auth", search: inviteToken ? { invite: inviteToken } : {} });
        setForm((f) => ({ ...EMPTY_FORM, email: f.email }));
        return;
      }

      login(data.user);
      goAfterLogin();
    } catch (err) {
      setError((err as Error).message);
      setErrorCode((err as ApiError).code || "");
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    try {
      await apiFetch("/auth/resend-verification", {
        method: "POST",
        body: JSON.stringify({ email: form.email }),
      });
      setError("");
      setErrorCode("");
      setNotice("If that account needs it, a new verification link is on its way.");
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <div className="kausap-root">
      <GrainOverlay />
      <div className="auth-split-wrapper">
        {/* Visual Side */}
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
              <LogoMark size={26} />
              <span>Kausap</span>
            </Link>

            <div className="auth-visual-footer">
              <p>© 2026 Kausap Inc.</p>
              <div className="auth-legal-links">
                <Link to="/terms">Terms</Link>
                <span>•</span>
                <Link to="/privacy">Privacy</Link>
              </div>
            </div>
          </div>
        </div>

        {/* Form Side */}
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
            <h1 className="auth-title">
              <SplitReveal
                key={mode}
                text={isSignup ? "Create your account" : "Welcome back"}
              />
            </h1>

            {notice && <div className="dash-error-msg">{notice}</div>}
            {error && (
              <div className="dash-error-msg">
                {error}
                {errorCode === "EMAIL_NOT_VERIFIED" && (
                  <>
                    {" "}
                    <button
                      type="button"
                      onClick={handleResendVerification}
                      style={{
                        background: "none",
                        border: "none",
                        color: "inherit",
                        textDecoration: "underline",
                        cursor: "pointer",
                        padding: 0,
                      }}
                    >
                      Resend email
                    </button>
                  </>
                )}
              </div>
            )}

            <form className="auth-form" onSubmit={handleSubmit}>
              {isSignup && (
                <label className="field">
                  <span>Full name</span>
                  <input
                    type="text"
                    value={form.name}
                    onChange={update("name")}
                    placeholder="Enter your full name"
                    autoComplete="name"
                    required
                  />
                </label>
              )}

              <label className="field">
                <span>Email</span>
                <input
                  type="email"
                  value={form.email}
                  onChange={update("email")}
                  placeholder="Enter your email"
                  autoComplete="email"
                  required
                />
              </label>

              <label className="field">
                <span>Password</span>
                <div className="password-input-wrap">
                  <input
                    type={showPassword ? "text" : "password"}
                    value={form.password}
                    onChange={update("password")}
                    placeholder="Enter your password"
                    autoComplete={
                      isSignup ? "new-password" : "current-password"
                    }
                    required
                  />
                  <button
                    type="button"
                    className="password-toggle-btn"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={
                      showPassword ? "Hide password" : "Show password"
                    }
                  >
                    {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </label>

              {!isSignup && (
                <span style={{ fontSize: "0.85rem", alignSelf: "flex-end" }}>
                  <Link to="/forgot-password">Forgot password?</Link>
                  {" · "}
                  <Link to="/login-link">Signed up with Facebook? Get a sign-in link</Link>
                </span>
              )}

              {isSignup && (
                <label className="field">
                  <span>Confirm password</span>
                  <div className="password-input-wrap">
                    <input
                      type={showConfirmPassword ? "text" : "password"}
                      value={form.confirmPassword}
                      onChange={update("confirmPassword")}
                      placeholder="Confirm your password"
                      autoComplete="new-password"
                      required
                    />
                    <button
                      type="button"
                      className="password-toggle-btn"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      aria-label={
                        showConfirmPassword
                          ? "Hide confirm password"
                          : "Show confirm password"
                      }
                    >
                      {showConfirmPassword ? (
                        <EyeOff size={15} />
                      ) : (
                        <Eye size={15} />
                      )}
                    </button>
                  </div>
                </label>
              )}

              <button
                type="submit"
                className="btn btn-primary btn-block btn-submit"
                disabled={loading}
              >
                {loading ? "Loading.." : isSignup ? "Create account" : "Log in"}
              </button>
            </form>

            <div className="auth-divider">
              <span /> or <span />
            </div>

            <div className="auth-social">
              <button
                type="button"
                className="btn-social-white"
                onClick={handleFacebookLogin}
                disabled={loading}
              >
                <FacebookIcon />
                Continue with Facebook
              </button>
            </div>

            <p className="auth-switch">
              {isSignup ? (
                <>
                  Already have an account?{" "}
                  <button
                    type="button"
                    onClick={() => handleModeSwitch("login")}
                  >
                    Log in
                  </button>
                </>
              ) : (
                <>
                  Don&apos;t have an account yet?{" "}
                  <button
                    type="button"
                    onClick={() => handleModeSwitch("signup")}
                  >
                    Create one
                  </button>
                </>
              )}
            </p>
          </div>

          <p className="auth-disclaimer">
            By continuing, you agree to our{" "}
            <Link to="/terms">Terms of Service</Link> and acknowledge our{" "}
            <Link to="/privacy">Privacy Policy</Link>.
          </p>
        </div>
      </div>
    </div>
  );
}
