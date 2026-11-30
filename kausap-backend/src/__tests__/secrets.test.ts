import { describe, it, expect, vi } from "vitest";
import crypto from "crypto";

vi.mock("../lib/prisma.js", () => ({ prisma: {} }));
process.env.TOKEN_ENCRYPTION_KEY = crypto.randomBytes(32).toString("base64");

import { encryptSecret, decryptSecret } from "../lib/secrets.js";

describe("secrets", () => {
  it("round-trips and does not store plaintext", () => {
    const enc = encryptSecret("EAAB-page-token");
    expect(enc.startsWith("enc:v1:")).toBe(true);
    expect(enc).not.toContain("EAAB");
    expect(decryptSecret(enc)).toBe("EAAB-page-token");
  });

  it("uses a fresh IV each time", () => {
    expect(encryptSecret("x")).not.toBe(encryptSecret("x"));
  });

  it("reads legacy plaintext unchanged", () => {
    expect(decryptSecret("EAAB-legacy")).toBe("EAAB-legacy");
  });

  it("rejects tampered ciphertext", () => {
    const enc = encryptSecret("secret");
    const [iv, tag, data] = enc.slice("enc:v1:".length).split(".");
    const flipped = Buffer.from(data, "base64");
    flipped[0] ^= 1;
    expect(() => decryptSecret(`enc:v1:${iv}.${tag}.${flipped.toString("base64")}`)).toThrow();
  });
});
