import jwt from "jsonwebtoken";

// Single source of truth for the JWT signing secret.
// Fails fast at startup instead of silently falling back to a hardcoded
// string, which would let anyone forge tokens if JWT_SECRET is ever unset.
if (!process.env.JWT_SECRET) {
  throw new Error("JWT_SECRET is not defined in the environment");
}

export const JWT_SECRET: string = process.env.JWT_SECRET;

export interface TokenPayload {
  userId: string;
  workspaceId: string;
  // Missing on tokens issued before this field existed; treated as 0.
  tv?: number;
}

export function signToken(user: { id: string; workspaceId: string; tokenVersion: number }) {
  const payload: TokenPayload = {
    userId: user.id,
    workspaceId: user.workspaceId,
    tv: user.tokenVersion,
  };
  return jwt.sign(payload, JWT_SECRET, { expiresIn: "7d" });
}
