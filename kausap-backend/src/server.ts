import "dotenv/config";
import http from "http";
import express from "express";
import cors from "cors";
import { authRouter } from "./routes/auth.js";
import { documentRouter } from "./routes/documents.js";
import { chatRouter } from "./routes/chat.js";
import { webhookRouter } from "./routes/webhooks.js";
import { pageRouter } from "./routes/pages.js";
import { inboxRouter } from "./routes/inbox.js";
import { workspaceRouter } from "./routes/workspace.js";
import { teamRouter } from "./routes/team.js";
import { initSocket } from "./lib/socket.js";
import { globalLimiter } from "./middleware/rateLimiter.js";
import { billingRouter } from "./routes/billing.js";
import { allowedOrigins } from "./lib/corsOrigins.js";

import { encryptLegacyPageTokens } from "./lib/secrets.js";
import { validateAiConfig } from "./lib/aiConfig.js";

validateAiConfig();
// Also fails startup in production when TOKEN_ENCRYPTION_KEY is missing.
await encryptLegacyPageTokens();

// Run the BullMQ worker in-process unless RUN_WORKER=false (separate worker.ts process).
if (process.env.RUN_WORKER !== "false") {
  await import("./workers/metaWorker.js");
}

const app = express();
const PORT = process.env.PORT || 4000;

// Trust reverse proxies (ngrok / Cloudflare / Nginx) to retrieve accurate client IP addresses
app.set("trust proxy", 1);

app.use(cors({ origin: allowedOrigins, credentials: true }));

// Apply global rate limiting across all routes
app.use(globalLimiter);

// Parse JSON while preserving raw body for Meta signature verification
app.use(
  express.json({
    verify: (req: any, _res, buf) => {
      req.rawBody = buf;
    },
  }),
);

// Routes
app.use("/api/auth", authRouter);
app.use("/api/documents", documentRouter);
app.use("/api/chat", chatRouter);
app.use("/api/pages", pageRouter);
app.use("/api/inbox", inboxRouter);
app.use("/api/workspace", workspaceRouter);
app.use("/api/team", teamRouter);
app.use("/api/billing", billingRouter);

// Webhook endpoints
app.use("/webhook", webhookRouter);
app.use("/api/webhooks", webhookRouter);

// Health check
app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

const httpServer = http.createServer(app);
initSocket(httpServer);

httpServer.listen(Number(PORT), "0.0.0.0", () => {
  console.log(`Kausap backend listening on http://localhost:${PORT}`);
});
