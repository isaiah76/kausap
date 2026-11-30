import { useEffect, useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { Sun, Moon, Eye, EyeOff, Mail } from "lucide-react";
import { apiFetch } from "../../../lib/api";
import { useAuth } from "../../../context/AuthContext";
import { useTheme } from "../../../context/ThemeContext";
import { useToast } from "../../../context/ToastContext";
import { Avatar, Card } from "../ui";
import type { User } from "../../../types/api";

export function AccountSection() {
  const { currentUser, updateUser } = useAuth();
  const { theme, setTheme } = useTheme();
  const toast = useToast();

  // Facebook-only accounts have no password and (once verified) no editable email.
  const isFacebookUser = currentUser?.hasPassword === false;

  const [name, setName] = useState(currentUser?.name || "");
  const [email, setEmail] = useState(currentUser?.email || "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  useEffect(() => {
    if (currentUser) {
      setName(currentUser.name || "");
      setEmail(currentUser.email || "");
    }
  }, [currentUser]);

  const saveAccount = useMutation({
    mutationFn: async (input: {
      profile: Record<string, unknown>;
      password: { currentPassword: string; newPassword: string } | null;
    }) => {
      const profileRes = await apiFetch<{ user?: User; message?: string }>("/auth/profile", {
        method: "PUT",
        body: JSON.stringify(input.profile),
      });
      if (profileRes.user) updateUser(profileRes.user);

      if (input.password) {
        // Changing the password ends other sessions; the response re-issues this one's cookie.
        await apiFetch("/auth/password", { method: "PUT", body: JSON.stringify(input.password) });
        localStorage.removeItem("kausap_token"); // a legacy token would now be revoked
      }
      return profileRes;
    },
    onSuccess: (res, input) => {
      if (input.password) {
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
      }
      toast.success(res.message || "Account settings updated.");
    },
    onError: (err) => toast.error(err.message || "Failed to update account settings."),
  });
  const savingAccount = saveAccount.isPending;

  const handleSaveAccount = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error("Name cannot be empty.");
      return;
    }
    if (!isFacebookUser && !email.trim()) {
      toast.error("Email cannot be empty.");
      return;
    }

    // Facebook-only accounts can set an email only while theirs is a placeholder.
    const canEditEmail = !isFacebookUser || currentUser?.emailVerified === false;
    const emailChanged =
      canEditEmail &&
      email.trim() &&
      email.trim().toLowerCase() !== (currentUser?.email || "").toLowerCase();

    if (emailChanged && !isFacebookUser && !currentPassword) {
      toast.error("Enter your current password to change your email.");
      return;
    }

    const isPasswordProvided = !isFacebookUser && Boolean(currentPassword || newPassword || confirmPassword);
    if (isPasswordProvided) {
      if (!newPassword) {
        toast.error("Please enter a new password.");
        return;
      }
      if (newPassword !== confirmPassword) {
        toast.error("New passwords do not match.");
        return;
      }
      if (newPassword.length < 8) {
        toast.error("New password must be at least 8 characters.");
        return;
      }
    }

    saveAccount.mutate({
      profile: {
        name: name.trim(),
        ...(emailChanged && { email: email.trim() }),
        ...(emailChanged && !isFacebookUser && { currentPassword }),
      },
      password: isPasswordProvided ? { currentPassword, newPassword } : null,
    });
  };

  const resendVerification = useMutation({
    mutationFn: () =>
      apiFetch("/auth/resend-verification", { method: "POST", body: JSON.stringify({ email: currentUser!.email }) }),
    onSuccess: () => toast.success("Verification email sent. Check your inbox."),
    onError: (err) => toast.error(err.message || "Could not send the verification email."),
  });
  const resendingVerification = resendVerification.isPending;
  const handleResendVerification = () => resendVerification.mutate();

  return (
          <div
            style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}
          >
            <Card>
              <h3
                style={{
                  color: "var(--fg)",
                  fontSize: "1.1rem",
                  marginBottom: "1.25rem",
                }}
              >
                Profile & Security
              </h3>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "1.25rem",
                  marginBottom: "1.5rem",
                }}
              >
                <Avatar name={currentUser?.name} size={54} />
                <div>
                  <h4
                    style={{
                      color: "var(--fg)",
                      margin: 0,
                      fontSize: "1.05rem",
                    }}
                  >
                    {currentUser?.name || "Account"}
                  </h4>
                  <p
                    style={{
                      color: "var(--muted)",
                      fontSize: "0.85rem",
                      marginTop: "2px",
                    }}
                  >
                    {isFacebookUser
                      ? currentUser?.email && !currentUser.email.startsWith("fb_")
                        ? currentUser.email
                        : "Facebook Connected Account"
                      : currentUser?.email}
                  </p>
                </div>
              </div>

              {currentUser?.emailVerified === false &&
                !currentUser.email?.startsWith("fb_") && (
                  <div className="dash-error-msg" style={{ marginBottom: "1rem" }}>
                    Your email address isn&apos;t verified yet. Check your inbox for the
                    link, or{" "}
                    <button
                      type="button"
                      onClick={handleResendVerification}
                      disabled={resendingVerification}
                      style={{
                        background: "none",
                        border: "none",
                        color: "inherit",
                        textDecoration: "underline",
                        cursor: "pointer",
                        padding: 0,
                      }}
                    >
                      {resendingVerification ? "sending..." : "send it again"}
                    </button>
                    .
                  </div>
                )}

              <form onSubmit={handleSaveAccount}>
                {isFacebookUser ? (
                  <div>
                    <div className="dash-field" style={{ marginTop: 0 }}>
                      <label className="dash-field-label">Full Name</label>
                      <input
                        type="text"
                        className="dash-field-textarea"
                        style={{ height: "42px", padding: "0.5rem 0.85rem" }}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Enter your full name"
                        required
                      />
                    </div>
                    {currentUser?.emailVerified === false && (
                      <div className="dash-field">
                        <label className="dash-field-label">
                          Email Address (needed to accept team invites)
                        </label>
                        <input
                          type="email"
                          className="dash-field-textarea"
                          style={{ height: "42px", padding: "0.5rem 0.85rem" }}
                          value={email.startsWith("fb_") ? "" : email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="you@example.com"
                        />
                      </div>
                    )}
                    <div
                      style={{
                        marginTop: "1.25rem",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "0.6rem",
                        padding: "0.6rem 0.9rem",
                        borderRadius: "8px",
                        background: "rgba(59, 130, 246, 0.08)",
                        border: "1px solid rgba(59, 130, 246, 0.25)",
                        color: "var(--fg)",
                        fontSize: "0.85rem",
                      }}
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="#1877F2">
                        <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
                      </svg>
                      <span>
                        Signed in via <strong>Facebook</strong>. Authentication and login credentials are managed through your Facebook account.
                      </span>
                    </div>
                  </div>
                ) : (
                  <>
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
                        gap: "1rem",
                      }}
                    >
                      <div className="dash-field" style={{ marginTop: 0 }}>
                        <label className="dash-field-label">Full Name</label>
                        <input
                          type="text"
                          className="dash-field-textarea"
                          style={{ height: "42px", padding: "0.5rem 0.85rem" }}
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="Enter your full name"
                          required
                        />
                      </div>

                      <div className="dash-field" style={{ marginTop: 0 }}>
                        <label className="dash-field-label">Email Address</label>
                        <input
                          type="email"
                          className="dash-field-textarea"
                          style={{ height: "42px", padding: "0.5rem 0.85rem" }}
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="Enter your email address"
                          required
                        />
                      </div>
                    </div>

                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "1rem",
                        marginTop: "1.25rem",
                        paddingTop: "1.25rem",
                        borderTop: "1px solid var(--line)",
                      }}
                    >
                      <div className="dash-field" style={{ marginTop: 0 }}>
                        <label className="dash-field-label">Current Password</label>
                        <div
                          style={{
                            position: "relative",
                            display: "flex",
                            alignItems: "center",
                          }}
                        >
                          <input
                            type={showCurrentPassword ? "text" : "password"}
                            className="dash-field-textarea"
                            style={{
                              height: "42px",
                              padding: "0.5rem 2.4rem 0.5rem 0.85rem",
                              width: "100%",
                            }}
                            value={currentPassword}
                            onChange={(e) => setCurrentPassword(e.target.value)}
                            placeholder="Enter current password"
                          />
                          <button
                            type="button"
                            onClick={() => setShowCurrentPassword((prev) => !prev)}
                            style={{
                              position: "absolute",
                              right: "0.75rem",
                              background: "none",
                              border: "none",
                              color: "var(--muted)",
                              cursor: "pointer",
                              display: "flex",
                              alignItems: "center",
                              padding: 0,
                            }}
                            aria-label={
                              showCurrentPassword
                                ? "Hide password"
                                : "Show password"
                            }
                          >
                            {showCurrentPassword ? (
                              <EyeOff size={16} />
                            ) : (
                              <Eye size={16} />
                            )}
                          </button>
                        </div>
                      </div>

                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns:
                            "repeat(auto-fit, minmax(260px, 1fr))",
                          gap: "1rem",
                        }}
                      >
                        <div className="dash-field" style={{ marginTop: 0 }}>
                          <label className="dash-field-label">New Password</label>
                          <div
                            style={{
                              position: "relative",
                              display: "flex",
                              alignItems: "center",
                            }}
                          >
                            <input
                              type={showNewPassword ? "text" : "password"}
                              className="dash-field-textarea"
                              style={{
                                height: "42px",
                                padding: "0.5rem 2.4rem 0.5rem 0.85rem",
                                width: "100%",
                              }}
                              value={newPassword}
                              onChange={(e) => setNewPassword(e.target.value)}
                              placeholder="Minimum 6 characters"
                            />
                            <button
                              type="button"
                              onClick={() => setShowNewPassword((prev) => !prev)}
                              style={{
                                position: "absolute",
                                right: "0.75rem",
                                background: "none",
                                border: "none",
                                color: "var(--muted)",
                                cursor: "pointer",
                                display: "flex",
                                alignItems: "center",
                                padding: 0,
                              }}
                              aria-label={
                                showNewPassword ? "Hide password" : "Show password"
                              }
                            >
                              {showNewPassword ? (
                                <EyeOff size={16} />
                              ) : (
                                <Eye size={16} />
                              )}
                            </button>
                          </div>
                        </div>

                        <div className="dash-field" style={{ marginTop: 0 }}>
                          <label className="dash-field-label">
                            Confirm New Password
                          </label>
                          <div
                            style={{
                              position: "relative",
                              display: "flex",
                              alignItems: "center",
                            }}
                          >
                            <input
                              type={showConfirmPassword ? "text" : "password"}
                              className="dash-field-textarea"
                              style={{
                                height: "42px",
                                padding: "0.5rem 2.4rem 0.5rem 0.85rem",
                                width: "100%",
                              }}
                              value={confirmPassword}
                              onChange={(e) => setConfirmPassword(e.target.value)}
                              placeholder="Re-enter password"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setShowConfirmPassword((prev) => !prev)
                              }
                              style={{
                                position: "absolute",
                                right: "0.75rem",
                                background: "none",
                                border: "none",
                                color: "var(--muted)",
                                cursor: "pointer",
                                display: "flex",
                                alignItems: "center",
                                padding: 0,
                              }}
                              aria-label={
                                showConfirmPassword
                                ? "Hide password"
                                : "Show password"
                            }
                          >
                            {showConfirmPassword ? (
                              <EyeOff size={16} />
                            ) : (
                              <Eye size={16} />
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </>
              )}

                <div
                  style={{
                    display: "flex",
                    justifyContent: "flex-end",
                    marginTop: "1.5rem",
                  }}
                >
                  <button
                    type="submit"
                    className="btn btn-primary btn-sm"
                    disabled={savingAccount}
                  >
                    {savingAccount ? "Saving..." : "Save changes"}
                  </button>
                </div>
              </form>
            </Card>

            <Card>
              <h3
                style={{
                  color: "var(--fg)",
                  fontSize: "1.1rem",
                  marginBottom: "1.25rem",
                }}
              >
                Appearance
              </h3>
              <div style={{ display: "flex", gap: "0.75rem" }}>
                <button
                  type="button"
                  onClick={() => setTheme("dark")}
                  aria-pressed={theme === "dark"}
                  className={`btn btn-sm ${theme === "dark" ? "btn-primary" : "btn-ghost"}`}
                >
                  <Moon size={15} /> Dark
                </button>
                <button
                  type="button"
                  onClick={() => setTheme("light")}
                  aria-pressed={theme === "light"}
                  className={`btn btn-sm ${theme === "light" ? "btn-primary" : "btn-ghost"}`}
                >
                  <Sun size={15} /> Light
                </button>
              </div>
            </Card>
          </div>
        
  );
}
