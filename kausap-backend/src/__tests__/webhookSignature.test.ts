import { describe, it, expect, vi } from "vitest";
import crypto from "crypto";

vi.mock("../queues/messageQueue.js", () => ({ messageQueue: { add: vi.fn() } }));
process.env.META_APP_SECRET = "secret";

import { verifyMetaSignature } from "../routes/webhooks.js";

const sign = (body: string) =>
  "sha256=" + crypto.createHmac("sha256", "secret").update(body).digest("hex");

const req = (body: string, signature?: string) =>
  ({ headers: { "x-hub-signature-256": signature }, rawBody: Buffer.from(body), body: {} }) as any;

describe("verifyMetaSignature", () => {
  it("accepts a correct signature", () => {
    expect(verifyMetaSignature(req("{}", sign("{}")))).toBe(true);
  });
  it("rejects a tampered body, a bad signature and a missing header", () => {
    expect(verifyMetaSignature(req("{\"a\":1}", sign("{}")))).toBe(false);
    expect(verifyMetaSignature(req("{}", "sha256=abc"))).toBe(false);
    expect(verifyMetaSignature(req("{}"))).toBe(false);
  });
});
