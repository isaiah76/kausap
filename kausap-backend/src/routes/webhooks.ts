import { Router, Request, Response } from "express";
import crypto from "crypto";
import { messageQueue } from "../queues/messageQueue.js";
import { webhookLimiter } from "../middleware/rateLimiter.js";

export const webhookRouter = Router();

export function verifyMetaSignature(req: any): boolean {
  const signature = req.headers["x-hub-signature-256"] as string;
  const appSecret = process.env.META_APP_SECRET;

  if (!appSecret) {
    // Fail closed: never trust an unverified request. A missing secret is a
    // misconfiguration, not a reason to accept unsigned webhook payloads.
    console.error("META_APP_SECRET is not configured — rejecting webhook.");
    return false;
  }

  if (!signature) {
    console.warn("❌ Missing x-hub-signature-256 header on incoming webhook");
    return false;
  }

  try {
    const elements = signature.split("=");
    const expectedHash = elements[1];

    if (!expectedHash) {
      return false;
    }

    const hmac = crypto.createHmac("sha256", appSecret);
    hmac.update(req.rawBody || JSON.stringify(req.body));
    const calculatedHash = hmac.digest("hex");

    const expectedBuf = Buffer.from(expectedHash, "utf8");
    const calculatedBuf = Buffer.from(calculatedHash, "utf8");

    // timingSafeEqual throws on mismatched lengths rather than returning
    // false, so check that first to avoid crashing the request handler.
    if (expectedBuf.length !== calculatedBuf.length) {
      return false;
    }

    return crypto.timingSafeEqual(calculatedBuf, expectedBuf);
  } catch (err) {
    console.error("Failed to verify Meta webhook signature:", err);
    return false;
  }
}

// GET: Verification Handshake
webhookRouter.get(["/", "/meta"], (req: Request, res: Response): any => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  const verifyToken = process.env.META_VERIFY_TOKEN || process.env.VERIFY_TOKEN;

  if (mode === "subscribe" && token === verifyToken) {
    console.log("✅ Meta Webhook successfully verified");
    return res.status(200).send(challenge);
  }

  return res.sendStatus(403);
});

// POST: Inbound Message Ingestion (with rate limiter applied)
webhookRouter.post(
  ["/", "/meta"],
  webhookLimiter,
  async (req: Request, res: Response): Promise<any> => {
    if (!verifyMetaSignature(req)) {
      console.warn("⛔ Rejected untrusted webhook: Invalid HMAC signature");
      return res.status(403).send("Invalid signature");
    }

    const body = req.body;

    if (body.object === "page" || body.object === "instagram") {
      // Queue everything before answering: a 200 tells Meta not to retry, so a
      // failed enqueue must surface as a 500 or the message is lost for good.
      try {
        for (const entry of body.entry || []) {
          const pageId = entry.id;

          for (const messagingEvent of entry.messaging || []) {
            const message = messagingEvent.message;
            if (!message || message.is_echo) continue;

            const imageAttachment = (message.attachments || []).find(
              (a: any) => a.type === "image",
            );
            const text = message.text || "";

            // Skip events we don't handle at all (e.g. stickers, audio,
            // read receipts already filtered out above) — but still process
            // an image with no caption, since that's the whole point.
            if (!text && !imageAttachment) continue;

            console.log(
              `📥 Inbound message from ${messagingEvent.sender.id} to Page ${pageId}: ${
                text || "[image]"
              }`,
            );
            await messageQueue.add("process-meta-message", {
              pageId,
              senderPsid: messagingEvent.sender.id,
              messageId: message.mid,
              text,
              attachmentUrl: imageAttachment?.payload?.url || null,
            });
          }
        }
      } catch (err) {
        console.error("Failed to enqueue Meta webhook events:", err);
        return res.sendStatus(500);
      }

      res.status(200).send("EVENT_RECEIVED");
    } else {
      res.sendStatus(404);
    }
  },
);
