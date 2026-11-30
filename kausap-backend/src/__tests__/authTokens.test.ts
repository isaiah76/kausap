import { describe, it, expect, vi, beforeEach } from "vitest";
import crypto from "crypto";

const prisma = vi.hoisted(() => ({
  authToken: {
    findFirst: vi.fn(),
    findUnique: vi.fn(),
    deleteMany: vi.fn(),
    create: vi.fn(),
  },
  $transaction: vi.fn(),
}));
const sendMail = vi.hoisted(() => vi.fn());
vi.mock("../lib/prisma.js", () => ({ prisma }));
vi.mock("../lib/mailer.js", () => ({ sendMail }));

import { consumeToken, sendPasswordResetEmail, sendVerificationEmail } from "../lib/authTokens.js";

const sha = (t: string) => crypto.createHash("sha256").update(t).digest("hex");
const row = (over: object = {}) => ({
  id: "t1",
  userId: "u1",
  type: "PASSWORD_RESET",
  expiresAt: new Date(Date.now() + 60_000),
  ...over,
});

beforeEach(() => vi.resetAllMocks());

describe("consumeToken", () => {
  it("looks tokens up by hash, never by the raw value", async () => {
    prisma.authToken.findUnique.mockResolvedValue(row());
    prisma.authToken.deleteMany.mockResolvedValue({ count: 1 });
    expect(await consumeToken("abc", "PASSWORD_RESET")).toBe("u1");
    expect(prisma.authToken.findUnique).toHaveBeenCalledWith({ where: { tokenHash: sha("abc") } });
  });

  it("rejects expired, wrong-type, unknown and non-string tokens", async () => {
    prisma.authToken.findUnique.mockResolvedValue(row({ expiresAt: new Date(Date.now() - 1) }));
    expect(await consumeToken("abc", "PASSWORD_RESET")).toBeNull();
    prisma.authToken.findUnique.mockResolvedValue(row({ type: "EMAIL_VERIFY" }));
    expect(await consumeToken("abc", "PASSWORD_RESET")).toBeNull();
    prisma.authToken.findUnique.mockResolvedValue(null);
    expect(await consumeToken("abc", "PASSWORD_RESET")).toBeNull();
    expect(await consumeToken(undefined as any, "PASSWORD_RESET")).toBeNull();
  });

  it("lets only one of two concurrent requests use a token", async () => {
    prisma.authToken.findUnique.mockResolvedValue(row());
    prisma.authToken.deleteMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
    const results = await Promise.all([
      consumeToken("abc", "PASSWORD_RESET"),
      consumeToken("abc", "PASSWORD_RESET"),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
  });
});

describe("sendPasswordResetEmail", () => {
  it("emails a link whose token is stored only as a hash", async () => {
    prisma.authToken.findFirst.mockResolvedValue(null);
    prisma.$transaction.mockResolvedValue([]);
    await sendPasswordResetEmail({ id: "u1", email: "a@b.co", name: "Ana" });

    const body: string = sendMail.mock.calls[0][2];
    const token = body.match(/reset-password\?token=([0-9a-f]{64})/)![1];
    expect(prisma.authToken.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ tokenHash: sha(token), type: "PASSWORD_RESET" }),
    });
  });

  it("sends nothing while a link was issued under a minute ago", async () => {
    prisma.authToken.findFirst.mockResolvedValue({ createdAt: new Date() });
    await sendPasswordResetEmail({ id: "u1", email: "a@b.co", name: "Ana" });
    expect(sendMail).not.toHaveBeenCalled();
  });
});

describe("sendVerificationEmail invite link", () => {
  const user = { id: "u1", email: "a@b.co", name: "Ana" };
  beforeEach(() => {
    prisma.authToken.findFirst.mockResolvedValue(null);
    prisma.$transaction.mockResolvedValue([]);
  });

  it("keeps a well-formed invite token in the link", async () => {
    await sendVerificationEmail(user, "b".repeat(64));
    expect(sendMail.mock.calls[0][2]).toContain(`&invite=${"b".repeat(64)}`);
  });

  it("drops anything that is not an invite token", async () => {
    await sendVerificationEmail(user, "x&evil=1");
    expect(sendMail.mock.calls[0][2]).not.toContain("invite=");
  });
});
