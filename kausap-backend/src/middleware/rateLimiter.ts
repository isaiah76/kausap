import rateLimit from "express-rate-limit";
import { AuthRequest } from "./auth.js";

// 1. Global API rate limiter
export const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: process.env.NODE_ENV === "production" ? 300 : 10000,
  // Meta and Stripe call from a handful of shared IPs; counting them here
  // would throttle every tenant's traffic together. Their signatures are
  // verified in the handlers, and webhookLimiter still guards Meta's route.
  skip: (req) =>
    /^\/(webhook|api\/webhooks|api\/billing\/webhook)(\/|\?|$)/.test(req.originalUrl),
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: "Too many requests from this IP. Please try again later.",
    code: "RATE_LIMIT_EXCEEDED",
  },
});

// 2. Strict limiter for Authentication
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: process.env.NODE_ENV === "production" ? 10 : 200,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: "Too many login/registration attempts. Please try again after 15 minutes.",
    code: "AUTH_RATE_LIMIT_EXCEEDED",
  },
});

// 3. AI / Chat Burst Limiter (with validation flag to allow custom key generator)
export const chatBurstLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: AuthRequest) => {
    return req.user?.workspaceId || req.ip || "anonymous";
  },
  validate: { keyGeneratorIpFallback: false },
  message: {
    error: "You are sending messages too quickly. Please wait a moment before trying again.",
    code: "AI_BURST_RATE_LIMIT_EXCEEDED",
  },
});

// 4. Live Agent Manual Reply Limiter
export const agentReplyLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: AuthRequest) => {
    return req.user?.userId || req.ip || "anonymous";
  },
  validate: { keyGeneratorIpFallback: false },
  message: {
    error: "Too many agent replies sent in a short time. Please slow down.",
    code: "AGENT_RATE_LIMIT_EXCEEDED",
  },
});

// 5. Meta Webhook Inbound Limiter
// Only failed requests count (bad signatures, enqueue errors), so valid
// traffic from Meta's shared IPs is never throttled but forged payloads are.
export const webhookLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 60,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: "Too many webhook payloads received.",
    code: "WEBHOOK_RATE_LIMIT_EXCEEDED",
  },
});

// 6. Document Upload Limiter (embedding each upload costs real API calls)
export const documentUploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: AuthRequest) => {
    return req.user?.workspaceId || req.ip || "anonymous";
  },
  validate: { keyGeneratorIpFallback: false },
  message: {
    error: "Too many document uploads in a short time. Please wait before uploading more.",
    code: "DOCUMENT_UPLOAD_RATE_LIMIT_EXCEEDED",
  },
});

// 7. Public landing-page demo (unauthenticated, costs Gemini calls)
export const demoLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: "You are sending messages too quickly. Please wait a moment before trying again.",
    code: "AI_BURST_RATE_LIMIT_EXCEEDED",
  },
});
