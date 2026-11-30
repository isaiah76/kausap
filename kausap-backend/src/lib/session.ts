import type { Request, Response } from "express";
import { signToken } from "./jwt.js";
import { allowedOrigins } from "./corsOrigins.js";

// The login JWT lives in an HttpOnly cookie, so page scripts (XSS) cannot read
// it. SameSite=Lax keeps the browser from attaching it to cross-site POST/PUT/
// DELETE requests; requireAuth also checks the Origin header as a second guard.
export const SESSION_COOKIE = "kausap_session";
const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // matches the JWT's 7 days

const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
};

/** Signs a fresh session token for the user and stores it in the cookie. */
export function startSession(
  res: Response,
  user: { id: string; workspaceId: string; tokenVersion: number },
) {
  res.cookie(SESSION_COOKIE, signToken(user), { ...cookieOptions, maxAge: SESSION_MAX_AGE_MS });
}

export function endSession(res: Response) {
  res.clearCookie(SESSION_COOKIE, cookieOptions);
}

/** Reads one cookie from a raw Cookie header (no cookie-parser dependency). */
export function readCookie(header: string | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq !== -1 && part.slice(0, eq).trim() === name) {
      try {
        return decodeURIComponent(part.slice(eq + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * For cookie-authenticated state changes: a browser always sends Origin on
 * cross-origin and same-origin POST/PUT/DELETE, so an Origin that isn't one of
 * ours means a cross-site request riding the cookie. No Origin = not a browser.
 */
export function isTrustedOrigin(req: Request): boolean {
  if (SAFE_METHODS.has(req.method)) return true;
  const origin = req.headers.origin;
  return !origin || allowedOrigins.includes(origin);
}
