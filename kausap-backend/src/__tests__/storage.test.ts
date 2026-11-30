import { describe, it, expect, afterEach } from "vitest";
import crypto from "crypto";

vi.hoisted(() => {
  process.env.JWT_SECRET = "test-secret";
});

import { vi } from "vitest";
import {
  deleteInboxAttachment,
  getMetaAttachmentUrl,
  isValidAttachmentFilename,
  readInboxAttachment,
  saveInboxAttachment,
  signAttachmentToken,
  validateImageBuffer,
  verifyAttachmentSignature,
} from "../lib/storage.js";

const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const createdFiles: string[] = [];

afterEach(async () => {
  delete process.env.S3_BUCKET;
  while (createdFiles.length > 0) {
    const f = createdFiles.pop()!;
    await deleteInboxAttachment(f);
  }
});

describe("attachment storage", () => {
  it("validates UUID image filenames and rejects traversal", () => {
    expect(isValidAttachmentFilename(`${crypto.randomUUID()}.png`)).toBe(true);
    expect(isValidAttachmentFilename("../secret.png")).toBe(false);
    expect(isValidAttachmentFilename("not-a-uuid.png")).toBe(false);
    expect(isValidAttachmentFilename(`${crypto.randomUUID()}.svg`)).toBe(false);
  });

  it("checks image magic bytes against MIME type", () => {
    expect(validateImageBuffer(PNG_BYTES, "image/png")).toBe(true);
    expect(validateImageBuffer(PNG_BYTES, "image/jpeg")).toBe(false);
    expect(validateImageBuffer(Buffer.from("not an image"), "image/png")).toBe(false);
  });

  it("saves, reads, and deletes local attachments", async () => {
    const saved = await saveInboxAttachment(PNG_BYTES, "image/png");
    createdFiles.push(saved.filename);
    expect(saved.appUrl).toBe(`/api/inbox/attachments/${saved.filename}`);

    const read = await readInboxAttachment(saved.filename);
    expect(read).not.toBeNull();
    expect(read!.contentType).toBe("image/png");
    const chunks: Buffer[] = [];
    for await (const chunk of read!.stream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    expect(Buffer.concat(chunks)).toEqual(PNG_BYTES);

    await deleteInboxAttachment(saved.filename);
    expect(await readInboxAttachment(saved.filename)).toBeNull();
  });

  it("signs and verifies short-lived attachment URLs and rejects expired/tampered links", async () => {
    const filename = `${crypto.randomUUID()}.png`;
    const { exp, sig } = signAttachmentToken(filename, 300);
    expect(verifyAttachmentSignature(filename, String(exp), sig)).toBe(true);
    expect(verifyAttachmentSignature(filename, String(exp - 1000), sig)).toBe(false);
    expect(verifyAttachmentSignature(filename, String(exp), "0".repeat(64))).toBe(false);

    const url = await getMetaAttachmentUrl(filename, "https://api.example.com");
    expect(url).toMatch(new RegExp(`^https://api\\.example\\.com/api/inbox/attachments/${filename}\\?exp=\\d+&sig=[0-9a-f]{64}$`));
  });
});
