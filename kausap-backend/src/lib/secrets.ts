import crypto from "crypto";
import { prisma } from "./prisma.js";

// AES-256-GCM encryption for secrets stored in the DB (Page access tokens).
// Stored form: "enc:v1:<iv>.<tag>.<ciphertext>" (base64). Values without the
// prefix are legacy plaintext and are still read; encryptLegacyPageTokens()
// converts them at startup.
const PREFIX = "enc:v1:";

function getKey(): Buffer | null {
  const raw = process.env.TOKEN_ENCRYPTION_KEY;
  if (!raw) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("TOKEN_ENCRYPTION_KEY is required in production (32 bytes, base64)");
    }
    return null;
  }
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) throw new Error("TOKEN_ENCRYPTION_KEY must decode to exactly 32 bytes");
  return key;
}

export function encryptSecret(plain: string): string {
  const key = getKey();
  if (!key) return plain; // dev fallback; production refuses to start via getKey()
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `${PREFIX}${[iv, cipher.getAuthTag(), data].map((b) => b.toString("base64")).join(".")}`;
}

export function decryptSecret(stored: string): string {
  if (!stored.startsWith(PREFIX)) return stored;
  const key = getKey();
  if (!key) throw new Error("TOKEN_ENCRYPTION_KEY is needed to read encrypted secrets");
  const [iv, tag, data] = stored.slice(PREFIX.length).split(".").map((p) => Buffer.from(p, "base64"));
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}

/** Idempotent startup pass: encrypts any Page token still stored as plaintext. */
export async function encryptLegacyPageTokens() {
  if (!getKey()) {
    console.warn("TOKEN_ENCRYPTION_KEY is unset: Page tokens are stored in plaintext (dev only).");
    return;
  }
  const pages = await prisma.connectedPage.findMany({
    where: { NOT: { accessToken: { startsWith: PREFIX } } },
    select: { id: true, accessToken: true },
  });
  for (const page of pages) {
    await prisma.connectedPage.update({
      where: { id: page.id },
      data: { accessToken: encryptSecret(page.accessToken) },
    });
  }
  if (pages.length) console.log(`🔐 Encrypted ${pages.length} legacy Page token(s).`);
}
