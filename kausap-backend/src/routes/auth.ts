import { Router, Request, Response } from "express";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { prisma } from "../lib/prisma.js";
import type { User, WorkspaceRole } from "../types/api.js";
import { authLimiter } from "../middleware/rateLimiter.js";
import { requireAuth, AuthRequest } from "../middleware/auth.js";
import { exchangeForLongLivedToken, isTokenForThisApp, subscribePage, savePage } from "../lib/meta.js";
import { startSession, endSession } from "../lib/session.js";
import { getActiveWorkspacePlan, PLAN_CONFIG } from "../lib/limits.js";
import { EMAIL_REGEX, normalizeEmail } from "../lib/email.js";
import {
  consumeToken,
  sendVerificationEmail,
  sendPasswordResetEmail,
  sendLoginLinkEmail,
} from "../lib/authTokens.js";

export const authRouter = Router();

const MIN_PASSWORD = 8;
const MAX_PASSWORD = 72; // bcrypt ignores everything past 72 bytes

// Facebook gives no email to some accounts; those get a placeholder address
// that can never receive mail, so it is never treated as verified.
const isPlaceholderEmail = (email: string) => /^fb_.+@kausap\.ai$/.test(email);

// Compared against when the email is unknown, so login timing doesn't reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 10);

function passwordProblem(password: unknown): string | null {
  if (typeof password !== "string") return "Password is required";
  if (password.length < MIN_PASSWORD) {
    return `Password must be at least ${MIN_PASSWORD} characters long`;
  }
  if (Buffer.byteLength(password) > MAX_PASSWORD) {
    return `Password must be at most ${MAX_PASSWORD} bytes long`;
  }
  return null;
}

// Never returns passwordHash: the client only learns whether one exists.
export function publicUser(user: {
  id: string;
  name: string;
  email: string;
  workspaceId: string;
  role: WorkspaceRole;
  facebookId: string | null;
  passwordHash: string | null;
  emailVerifiedAt: Date | null;
}): User {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    workspaceId: user.workspaceId,
    role: user.role,
    facebookId: user.facebookId,
    hasPassword: user.passwordHash !== null,
    emailVerified: user.emailVerifiedAt !== null,
  };
}

const findUserByEmail = (email: string) =>
  prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } } });

// 0. Sign out: drops the session cookie (the JWT itself stays valid until it expires,
// like any stateless token; changing the password revokes it everywhere).
authRouter.post("/logout", (_req: Request, res: Response) => {
  endSession(res);
  res.json({ success: true });
});

// 1. Current User Profile
authRouter.get("/me", requireAuth, async (req: AuthRequest, res: Response): Promise<any> => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.user!.userId } });
    if (!user) return res.status(404).json({ error: "User not found" });

    return res.json({ user: publicUser(user) });
  } catch (error) {
    return res.status(500).json({ error: "Failed to fetch user profile" });
  }
});

// 2. Facebook OAuth Sign-In / Sign-Up
authRouter.post("/facebook", authLimiter, async (req: Request, res: Response): Promise<any> => {
  try {
    const { accessToken } = req.body;
    if (!accessToken) {
      return res.status(400).json({ error: "Facebook access token is required" });
    }

    if (typeof accessToken !== "string" || !(await isTokenForThisApp(accessToken))) {
      return res.status(401).json({ error: "Invalid Facebook access token" });
    }

    const longLivedUserToken = await exchangeForLongLivedToken(accessToken);

    const fbRes = await fetch(
      `https://graph.facebook.com/v21.0/me?fields=id,name,email&access_token=${encodeURIComponent(longLivedUserToken)}`,
    );
    const fbProfile = await fbRes.json();

    if (!fbRes.ok || !fbProfile.id) {
      console.error("Facebook Auth Error:", fbProfile);
      return res.status(401).json({ error: "Invalid Facebook access token" });
    }

    const fbEmail: string | null = fbProfile.email ? normalizeEmail(fbProfile.email) : null;
    const name = fbProfile.name || "Facebook User";

    let user = await prisma.user.findUnique({
      where: { facebookId: fbProfile.id },
      include: { workspace: true },
    });

    if (!user) {
      // Facebook only hands out confirmed addresses, so a matching email means
      // the same person; link instead of creating a second account.
      const existing = fbEmail ? await findUserByEmail(fbEmail) : null;

      if (existing?.facebookId) {
        return res
          .status(409)
          .json({ error: "This email is already linked to a different Facebook account." });
      }

      if (existing) {
        // An unverified password account may have been registered by someone
        // who doesn't own the address. Facebook just proved ownership, so drop
        // that password and end any session that was opened with it.
        const takeover = existing.emailVerifiedAt === null;
        user = await prisma.user.update({
          where: { id: existing.id },
          data: {
            facebookId: fbProfile.id,
            ...(takeover && {
              emailVerifiedAt: new Date(),
              passwordHash: null,
              tokenVersion: { increment: 1 },
            }),
          },
          include: { workspace: true },
        });
      } else {
        const result = await prisma.$transaction(async (tx) => {
          const workspace = await tx.workspace.create({
            data: { name: `${name.split(" ")[0]}'s Workspace` },
          });

          const newUser = await tx.user.create({
            data: {
              name,
              email: fbEmail ?? `fb_${fbProfile.id}@kausap.ai`,
              passwordHash: null,
              emailVerifiedAt: fbEmail ? new Date() : null,
              workspaceId: workspace.id,
              facebookId: fbProfile.id,
            },
          });

          return { user: newUser, workspace };
        });

        user = { ...result.user, workspace: result.workspace };
      }
    }

    const connectedPages: any[] = [];
    try {
      // Only the owner connects Pages, same as POST /pages/connect.
      const accountsRes =
        user.role === "OWNER"
          ? await fetch(
              `https://graph.facebook.com/v21.0/me/accounts?fields=id,name,access_token,category&access_token=${encodeURIComponent(longLivedUserToken)}`,
            )
          : null;
      const accountsData = accountsRes ? await accountsRes.json() : null;

      if (accountsData?.data && Array.isArray(accountsData.data) && accountsData.data.length > 0) {
        const { plan } = await getActiveWorkspacePlan(user.workspaceId);
        const allowConnect = PLAN_CONFIG[plan].allowSocialConnections;

        for (const p of accountsData.data) {
          const pageId = p.id;
          const pageName = p.name;
          const pageAccessToken = p.access_token;

          if (!pageId || !pageAccessToken) continue;

          const existingPage = await prisma.connectedPage.findUnique({
            where: { pageId },
            select: { workspaceId: true },
          });

          if (existingPage && existingPage.workspaceId !== user.workspaceId) {
            console.log(
              `[auth] Page ${pageId} is already connected to workspace ${existingPage.workspaceId}, skipping.`,
            );
            continue;
          }

          if (!existingPage && !allowConnect) {
            continue;
          }

          await subscribePage(pageId, pageAccessToken);
          connectedPages.push(
            await savePage({
              workspaceId: user.workspaceId,
              pageId,
              pageName,
              accessToken: pageAccessToken,
            }),
          );
        }
      }
    } catch (pageErr) {
      console.warn("⚠️ Failed to auto-connect pages during Facebook login:", pageErr);
    }

    startSession(res, user);
    return res.json({ user: publicUser(user), connectedPages });
  } catch (error) {
    console.error("Facebook Sign-In Error:", error);
    return res.status(500).json({ error: "Failed to authenticate with Facebook" });
  }
});

// 3. Register. No session is issued: the address must be verified first.
authRouter.post("/register", authLimiter, async (req: Request, res: Response): Promise<any> => {
  try {
    const { name, password } = req.body;
    const email = typeof req.body.email === "string" ? normalizeEmail(req.body.email) : "";

    if (typeof name !== "string" || !name.trim() || !email || !password) {
      return res.status(400).json({ error: "Name, email, and password are required" });
    }

    const problem = passwordProblem(password);
    if (problem) return res.status(400).json({ error: problem });

    if (!EMAIL_REGEX.test(email)) {
      return res.status(400).json({ error: "Please provide a valid email address" });
    }

    if (await findUserByEmail(email)) {
      return res.status(409).json({
        error:
          "An account with this email already exists. Log in, or use “Forgot password” if it's yours.",
        code: "EMAIL_TAKEN",
      });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const user = await prisma.$transaction(async (tx) => {
      const workspace = await tx.workspace.create({
        data: { name: `${name.trim().split(" ")[0]}'s Workspace` },
      });

      return tx.user.create({
        data: { name: name.trim(), email, passwordHash, workspaceId: workspace.id },
      });
    });

    let emailSent = true;
    await sendVerificationEmail(user, req.body.inviteToken).catch((err) => {
      emailSent = false;
      console.error("Failed to send verification email:", err);
    });

    return res.status(201).json({ requiresVerification: true, email: user.email, emailSent });
  } catch (error: any) {
    if (error?.code === "P2002") {
      return res.status(409).json({
        error:
          "An account with this email already exists. Log in, or use “Forgot password” if it's yours.",
        code: "EMAIL_TAKEN",
      });
    }
    console.error("Register Error:", error);
    return res.status(500).json({ error: "Internal server error" });
  }
});

// 4. Login (email + password accounts only)
authRouter.post("/login", authLimiter, async (req: Request, res: Response): Promise<any> => {
  try {
    const { password } = req.body;
    const email = typeof req.body.email === "string" ? normalizeEmail(req.body.email) : "";

    if (!email || typeof password !== "string" || !password) {
      return res.status(400).json({ error: "Email and password are required" });
    }

    const user = await findUserByEmail(email);

    if (!user?.passwordHash) {
      await bcrypt.compare(password, DUMMY_HASH);
      if (user) {
        return res.status(401).json({
          error: "This account signs in with Facebook. Use “Continue with Facebook”.",
          code: "USE_FACEBOOK",
        });
      }
      return res.status(401).json({ error: "Invalid email or password" });
    }

    if (!(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(401).json({ error: "Invalid email or password" });
    }

    // Checked after the password so the response doesn't confirm an address to a stranger.
    if (!user.emailVerifiedAt) {
      return res.status(403).json({
        error: "Please verify your email address first. Check your inbox for the link.",
        code: "EMAIL_NOT_VERIFIED",
      });
    }

    startSession(res, user);
    return res.json({ user: publicUser(user) });
  } catch (error) {
    console.error("Login Error:", error);
    return res.status(500).json({ error: "Internal server error" });
  }
});

// 5. Confirm an email address from the emailed link
authRouter.post("/verify-email", authLimiter, async (req: Request, res: Response): Promise<any> => {
  try {
    const userId = await consumeToken(req.body.token, "EMAIL_VERIFY");
    if (!userId) {
      return res
        .status(400)
        .json({ error: "This verification link is invalid or has expired.", code: "INVALID_TOKEN" });
    }

    await prisma.user.update({ where: { id: userId }, data: { emailVerifiedAt: new Date() } });
    return res.json({ success: true });
  } catch (error) {
    console.error("Verify Email Error:", error);
    return res.status(500).json({ error: "Failed to verify email" });
  }
});

// The next two answer immediately and the same way for every address, so they
// can't be used to find out who has an account.
const GENERIC_MAIL_REPLY = {
  success: true,
  message: "If that address needs it, an email is on its way.",
};

// 6. Send the verification link again
authRouter.post(
  "/resend-verification",
  authLimiter,
  async (req: Request, res: Response): Promise<any> => {
    res.json(GENERIC_MAIL_REPLY);
    try {
      if (typeof req.body.email !== "string") return;
      const user = await findUserByEmail(normalizeEmail(req.body.email));
      if (user && !user.emailVerifiedAt && !isPlaceholderEmail(user.email)) {
        await sendVerificationEmail(user);
      }
    } catch (error) {
      console.error("Resend Verification Error:", error);
    }
  },
);

// 7. Start a password reset. Facebook-only accounts have no password to reset.
authRouter.post(
  "/forgot-password",
  authLimiter,
  async (req: Request, res: Response): Promise<any> => {
    res.json(GENERIC_MAIL_REPLY);
    try {
      if (typeof req.body.email !== "string") return;
      const user = await findUserByEmail(normalizeEmail(req.body.email));
      if (user?.passwordHash) {
        await sendPasswordResetEmail(user);
      }
    } catch (error) {
      console.error("Forgot Password Error:", error);
    }
  },
);

// 7b. Sign-in link by email, so a Facebook-only account is never locked out if
// it loses Facebook access. Needs a verified, real address; no password is created.
authRouter.post(
  "/login-link",
  authLimiter,
  async (req: Request, res: Response): Promise<any> => {
    res.json(GENERIC_MAIL_REPLY);
    try {
      if (typeof req.body.email !== "string") return;
      const user = await findUserByEmail(normalizeEmail(req.body.email));
      if (user && !user.passwordHash && user.emailVerifiedAt && !isPlaceholderEmail(user.email)) {
        await sendLoginLinkEmail(user);
      }
    } catch (error) {
      console.error("Login Link Error:", error);
    }
  },
);

authRouter.post(
  "/login-link/verify",
  authLimiter,
  async (req: Request, res: Response): Promise<any> => {
    try {
      const userId = await consumeToken(req.body.token, "LOGIN_LINK");
      const user = userId ? await prisma.user.findUnique({ where: { id: userId } }) : null;
      if (!user) {
        return res.status(400).json({
          error: "This sign-in link is invalid or has expired. Request a new one.",
          code: "INVALID_TOKEN",
        });
      }
      startSession(res, user);
    return res.json({ user: publicUser(user) });
    } catch (error) {
      console.error("Login Link Verify Error:", error);
      return res.status(500).json({ error: "Failed to sign in" });
    }
  },
);

// 8. Finish a password reset. Receiving the email also proves the address,
// and every existing session is ended.
authRouter.post(
  "/reset-password",
  authLimiter,
  async (req: Request, res: Response): Promise<any> => {
    try {
      const { token, password } = req.body;

      const problem = passwordProblem(password);
      if (problem) return res.status(400).json({ error: problem });

      const userId = await consumeToken(token, "PASSWORD_RESET");
      if (!userId) {
        return res.status(400).json({
          error: "This reset link is invalid or has expired. Request a new one.",
          code: "INVALID_TOKEN",
        });
      }

      const user = await prisma.user.findUnique({ where: { id: userId } });
      if (!user) {
        return res.status(400).json({ error: "This reset link is invalid or has expired." });
      }

      await prisma.user.update({
        where: { id: userId },
        data: {
          passwordHash: await bcrypt.hash(password, 10),
          tokenVersion: { increment: 1 },
          emailVerifiedAt: user.emailVerifiedAt ?? new Date(),
        },
      });

      return res.json({ success: true });
    } catch (error) {
      console.error("Reset Password Error:", error);
      return res.status(500).json({ error: "Failed to reset password" });
    }
  },
);

// 9. Update profile (name, and email for accounts allowed to change it)
authRouter.put("/profile", requireAuth, async (req: AuthRequest, res: Response): Promise<any> => {
  try {
    const { name, email, currentPassword } = req.body;

    if (typeof name !== "string" || !name.trim()) {
      return res.status(400).json({ error: "Name is required" });
    }

    const user = await prisma.user.findUnique({ where: { id: req.user!.userId } });
    if (!user) return res.status(404).json({ error: "User not found" });

    const newEmail = typeof email === "string" && email.trim() ? normalizeEmail(email) : user.email;
    const emailChanged = newEmail !== user.email.toLowerCase();

    if (emailChanged) {
      // A verified Facebook-only account takes its address from Facebook.
      if (!user.passwordHash && user.emailVerifiedAt) {
        return res.status(400).json({ error: "Your email is managed by your Facebook account." });
      }

      if (!EMAIL_REGEX.test(newEmail)) {
        return res.status(400).json({ error: "Please provide a valid email address" });
      }

      // Without this, a stolen session could swap the email, then reset the password.
      if (
        user.passwordHash &&
        !(typeof currentPassword === "string" && (await bcrypt.compare(currentPassword, user.passwordHash)))
      ) {
        return res.status(400).json({ error: "Enter your current password to change your email." });
      }

      const taken = await findUserByEmail(newEmail);
      if (taken && taken.id !== user.id) {
        return res.status(409).json({ error: "This email is already in use by another account" });
      }
    }

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        name: name.trim(),
        ...(emailChanged && { email: newEmail, emailVerifiedAt: null }),
      },
    });

    if (emailChanged) {
      await sendVerificationEmail(updated).catch((err) =>
        console.error("Failed to send verification email:", err),
      );
    }

    return res.json({
      success: true,
      user: publicUser(updated),
      message: emailChanged
        ? "Profile updated. Check your new address for a verification link."
        : "Profile updated successfully",
    });
  } catch (error: any) {
    if (error?.code === "P2002") {
      return res.status(409).json({ error: "This email is already in use by another account" });
    }
    console.error("Update Profile Error:", error);
    return res.status(500).json({ error: "Failed to update profile information" });
  }
});

// 10. Change password. Facebook-only accounts have none and cannot add one.
authRouter.put("/password", requireAuth, async (req: AuthRequest, res: Response): Promise<any> => {
  try {
    const { currentPassword, newPassword } = req.body;

    const problem = passwordProblem(newPassword);
    if (problem) return res.status(400).json({ error: problem });

    const user = await prisma.user.findUnique({ where: { id: req.user!.userId } });
    if (!user) return res.status(404).json({ error: "User not found" });

    if (!user.passwordHash) {
      return res
        .status(400)
        .json({ error: "This account signs in with Facebook and has no password." });
    }

    if (
      typeof currentPassword !== "string" ||
      !(await bcrypt.compare(currentPassword, user.passwordHash))
    ) {
      return res.status(400).json({ error: "Incorrect current password" });
    }

    // Bumping tokenVersion ends every other session; this one gets a fresh token.
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await bcrypt.hash(newPassword, 10), tokenVersion: { increment: 1 } },
    });

    startSession(res, updated);
    return res.json({ success: true, message: "Password updated successfully" });
  } catch (error) {
    console.error("Update Password Error:", error);
    return res.status(500).json({ error: "Failed to update password" });
  }
});
