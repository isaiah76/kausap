// kausap-backend/src/middleware/auth.ts
import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { JWT_SECRET, TokenPayload } from "../lib/jwt.js";
import { SESSION_COOKIE, readCookie, isTrustedOrigin } from "../lib/session.js";
import { prisma } from "../lib/prisma.js";

export interface AuthRequest extends Request {
  user?: {
    userId: string;
    workspaceId: string;
    role: "OWNER" | "MEMBER";
  };
}

export async function requireAuth(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<any> {
  // Bearer header first (older sessions, API clients), then the session cookie.
  const authHeader = req.headers.authorization;
  const bearer = authHeader?.startsWith("Bearer ") ? authHeader.split(" ")[1]?.trim() : undefined;
  const cookie = readCookie(req.headers.cookie, SESSION_COOKIE);
  const token = bearer || cookie;

  if (!token || token === "undefined" || token === "null") {
    return res.status(401).json({ error: "Unauthorized: Missing token" });
  }

  if (!bearer && !isTrustedOrigin(req)) {
    return res.status(403).json({ error: "Request origin not allowed" });
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET) as TokenPayload;

    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: { workspaceId: true, role: true, tokenVersion: true },
    });

    if (
      !user ||
      user.workspaceId !== payload.workspaceId ||
      user.tokenVersion !== (payload.tv ?? 0)
    ) {
      return res.status(401).json({ error: "Session no longer valid. Please log in again." });
    }

    req.user = {
      userId: payload.userId,
      workspaceId: user.workspaceId,
      role: user.role,
    };
    next();
  } catch (err: any) {
    console.error("🔒 JWT Verification Error:", err?.message || err);
    return res.status(401).json({ error: "Unauthorized: Invalid token" });
  }
}

export function requireOwner(req: AuthRequest, res: Response, next: NextFunction): any {
  if (req.user?.role !== "OWNER") {
    return res.status(403).json({ error: "Only the workspace owner can do this." });
  }
  next();
}
