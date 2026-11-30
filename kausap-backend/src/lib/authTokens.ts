import crypto from "crypto";
import type { AuthTokenType } from "@prisma/client";
import { prisma } from "./prisma.js";
import { sendMail } from "./mailer.js";

const FRONTEND_URL = (process.env.FRONTEND_URL || "http://localhost:5173").split(",")[0].trim();

const TTL_MS: Record<AuthTokenType, number> = {
  EMAIL_VERIFY: 24 * 60 * 60 * 1000,
  PASSWORD_RESET: 60 * 60 * 1000,
  LOGIN_LINK: 15 * 60 * 1000,
};

// A new link is not issued again within this window (stops mail flooding).
const RESEND_COOLDOWN_MS = 60 * 1000;

const hash = (token: string) => crypto.createHash("sha256").update(token).digest("hex");

/** Creates a single-use token, replacing any earlier one. Returns null while cooling down. */
async function issueToken(userId: string, type: AuthTokenType): Promise<string | null> {
  const latest = await prisma.authToken.findFirst({
    where: { userId, type },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  if (latest && Date.now() - latest.createdAt.getTime() < RESEND_COOLDOWN_MS) return null;

  const token = crypto.randomBytes(32).toString("hex");
  await prisma.$transaction([
    prisma.authToken.deleteMany({ where: { userId, type } }),
    prisma.authToken.create({
      data: {
        userId,
        type,
        tokenHash: hash(token),
        expiresAt: new Date(Date.now() + TTL_MS[type]),
      },
    }),
  ]);
  return token;
}

/** Validates and burns a token. Returns the user id, or null if invalid/expired/used. */
export async function consumeToken(token: string, type: AuthTokenType): Promise<string | null> {
  if (typeof token !== "string" || token.length > 200) return null;

  const row = await prisma.authToken.findUnique({ where: { tokenHash: hash(token) } });
  if (!row || row.type !== type || row.expiresAt < new Date()) return null;

  // deleteMany makes the burn atomic: of two concurrent requests only one gets count 1.
  const { count } = await prisma.authToken.deleteMany({ where: { id: row.id } });
  return count === 1 ? row.userId : null;
}

const INVITE_TOKEN = /^[0-9a-f]{64}$/;

/**
 * inviteToken is carried in the link so a person who signed up from a team
 * invite lands back on it after verifying. It is only echoed if it has the
 * exact shape of an invite token.
 */
export async function sendVerificationEmail(
  user: { id: string; email: string; name: string },
  inviteToken?: unknown,
) {
  const token = await issueToken(user.id, "EMAIL_VERIFY");
  if (!token) return;
  const invite =
    typeof inviteToken === "string" && INVITE_TOKEN.test(inviteToken) ? `&invite=${inviteToken}` : "";
  await sendMail(
    user.email,
    "Verify your Kausap email",
    `Hi ${user.name},\n\nConfirm your email address to finish setting up your Kausap account:\n\n${FRONTEND_URL}/verify-email?token=${token}${invite}\n\nThis link expires in 24 hours. If you didn't create an account, ignore this email.\n`,
  );
}

export async function sendPasswordResetEmail(user: { id: string; email: string; name: string }) {
  const token = await issueToken(user.id, "PASSWORD_RESET");
  if (!token) return;
  await sendMail(
    user.email,
    "Reset your Kausap password",
    `Hi ${user.name},\n\nSomeone asked to reset the password for your Kausap account. To choose a new one, open:\n\n${FRONTEND_URL}/reset-password?token=${token}\n\nThis link expires in 1 hour and works once. If this wasn't you, ignore this email; your password stays the same.\n`,
  );
}

/** One-time sign-in link for accounts that have no password (Facebook-only). */
export async function sendLoginLinkEmail(user: { id: string; email: string; name: string }) {
  const token = await issueToken(user.id, "LOGIN_LINK");
  if (!token) return;
  await sendMail(
    user.email,
    "Your Kausap sign-in link",
    `Hi ${user.name},\n\nUse this link to sign in to Kausap without Facebook:\n\n${FRONTEND_URL}/login-link?token=${token}\n\nIt expires in 15 minutes and works once. If you didn't ask for it, ignore this email.\n`,
  );
}
