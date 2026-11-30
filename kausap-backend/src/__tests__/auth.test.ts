import { describe, it, expect, vi, beforeEach, beforeAll, afterAll } from "vitest";
import express from "express";
import bcrypt from "bcryptjs";
import type { Server } from "http";

vi.hoisted(() => {
  process.env.JWT_SECRET = "test-secret";
});

const prisma = vi.hoisted(() => ({
  user: { findFirst: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
  workspace: { create: vi.fn() },
  connectedPage: { findUnique: vi.fn() },
  $transaction: vi.fn(),
}));
const meta = vi.hoisted(() => ({
  isTokenForThisApp: vi.fn(),
  subscribePage: vi.fn(),
  savePage: vi.fn(),
}));
const limits = vi.hoisted(() => ({
  getActiveWorkspacePlan: vi.fn(),
}));
const tokens = vi.hoisted(() => ({
  consumeToken: vi.fn(),
  sendVerificationEmail: vi.fn().mockResolvedValue(undefined),
  sendPasswordResetEmail: vi.fn().mockResolvedValue(undefined),
  sendLoginLinkEmail: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("../lib/prisma.js", () => ({ prisma }));
vi.mock("../lib/authTokens.js", () => tokens);
vi.mock("../lib/limits.js", () => ({
  PLAN_CONFIG: {
    STARTER: { allowSocialConnections: false },
    PRO: { allowSocialConnections: true },
  },
  getActiveWorkspacePlan: limits.getActiveWorkspacePlan,
}));
vi.mock("../lib/meta.js", () => ({
  exchangeForLongLivedToken: async (t: string) => t,
  isTokenForThisApp: meta.isTokenForThisApp,
  subscribePage: meta.subscribePage,
  savePage: meta.savePage,
}));
vi.mock("../middleware/rateLimiter.js", () => ({ authLimiter: (_q: any, _s: any, n: any) => n() }));
vi.mock("../middleware/auth.js", () => ({
  requireAuth: (req: any, _s: any, next: any) => {
    req.user = { userId: "u1", workspaceId: "w1", role: "OWNER" };
    next();
  },
}));

import { authRouter } from "../routes/auth.js";

let server: Server;
let base: string;
beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use("/auth", authRouter);
  await new Promise<void>((r) => (server = app.listen(0, r)));
  base = `http://127.0.0.1:${(server.address() as any).port}/auth`;
});
afterAll(() => server.close());
beforeEach(() => {
  vi.clearAllMocks();
  meta.isTokenForThisApp.mockResolvedValue(true);
  limits.getActiveWorkspacePlan.mockResolvedValue({ plan: "STARTER" });
  prisma.$transaction.mockImplementation(async (fn: any) => fn(prisma));
});

const post = async (path: string, body: object, method = "POST") => {
  const res = await fetch(base + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const cookie = res.headers.get("set-cookie");
  return { status: res.status, body: await res.json(), cookie };
};

const user = (over: object = {}) => ({
  id: "u1",
  name: "Ana",
  email: "ana@x.co",
  workspaceId: "w1",
  role: "OWNER",
  facebookId: null,
  passwordHash: bcrypt.hashSync("correct-horse", 4),
  emailVerifiedAt: new Date(),
  tokenVersion: 0,
  ...over,
});

describe("logout", () => {
  it("clears the session cookie", async () => {
    const res = await post("/logout", {});
    expect(res.status).toBe(200);
    expect(res.cookie).toMatch(/^kausap_session=;/);
  });
});

describe("register", () => {
  it("creates an unverified account, mails a link and issues no session", async () => {
    prisma.user.findFirst.mockResolvedValue(null);
    prisma.workspace.create.mockResolvedValue({ id: "w1" });
    prisma.user.create.mockImplementation(async ({ data }: any) => user({ ...data }));

    const res = await post("/register", { name: "Ana", email: "ANA@x.co ", password: "correct-horse" });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ requiresVerification: true, email: "ana@x.co", emailSent: true });
    expect(res.body.token).toBeUndefined();
    expect(tokens.sendVerificationEmail).toHaveBeenCalledOnce();
    expect(prisma.user.create.mock.calls[0][0].data).not.toHaveProperty("emailVerifiedAt");
  });

  it("reports when the verification email could not be sent", async () => {
    prisma.user.findFirst.mockResolvedValue(null);
    prisma.workspace.create.mockResolvedValue({ id: "w1" });
    prisma.user.create.mockImplementation(async ({ data }: any) => user({ ...data }));
    tokens.sendVerificationEmail.mockRejectedValueOnce(new Error("smtp down"));

    const res = await post("/register", { name: "Ana", email: "ana@x.co", password: "correct-horse" });
    expect(res.status).toBe(201);
    expect(res.body.emailSent).toBe(false);
  });

  it("passes the invite token through to the verification email", async () => {
    prisma.user.findFirst.mockResolvedValue(null);
    prisma.workspace.create.mockResolvedValue({ id: "w1" });
    prisma.user.create.mockImplementation(async ({ data }: any) => user({ ...data }));

    const inviteToken = "a".repeat(64);
    await post("/register", { name: "Ana", email: "ana@x.co", password: "correct-horse", inviteToken });
    expect(tokens.sendVerificationEmail.mock.calls[0][1]).toBe(inviteToken);
  });

  it("rejects short passwords and taken emails", async () => {
    expect((await post("/register", { name: "A", email: "a@x.co", password: "short" })).status).toBe(400);
    prisma.user.findFirst.mockResolvedValue(user());
    const taken = await post("/register", { name: "A", email: "a@x.co", password: "long-enough-pw" });
    expect(taken.status).toBe(409);

    prisma.user.findFirst.mockResolvedValue(null);
    prisma.workspace.create.mockResolvedValue({ id: "w1" });
    prisma.user.create.mockRejectedValue({ code: "P2002" });
    const race = await post("/register", { name: "A", email: "a@x.co", password: "long-enough-pw" });
    expect(race.status).toBe(409);
    expect(race.body.code).toBe("EMAIL_TAKEN");
  });
});

describe("login", () => {
  it("blocks an unverified account only after the right password", async () => {
    prisma.user.findFirst.mockResolvedValue(user({ emailVerifiedAt: null }));
    expect((await post("/login", { email: "ana@x.co", password: "wrong" })).status).toBe(401);
    const res = await post("/login", { email: "ana@x.co", password: "correct-horse" });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("EMAIL_NOT_VERIFIED");
    expect(res.body.token).toBeUndefined();
    expect(res.cookie).toBeNull();
  });

  it("logs a verified account in without leaking the hash", async () => {
    prisma.user.findFirst.mockResolvedValue(user());
    const res = await post("/login", { email: "ana@x.co", password: "correct-horse" });
    expect(res.status).toBe(200);
    // The session is an HttpOnly cookie; the token never appears in the body.
    expect(res.cookie).toMatch(/^kausap_session=.+HttpOnly/i);
    expect(res.cookie).toMatch(/SameSite=Lax/i);
    expect(res.body.token).toBeUndefined();
    expect(res.body.user).toMatchObject({ hasPassword: true, emailVerified: true });
    expect(JSON.stringify(res.body)).not.toContain("passwordHash");
  });

  it("does not let a Facebook-only account log in with a password", async () => {
    prisma.user.findFirst.mockResolvedValue(user({ passwordHash: null, facebookId: "fb1" }));
    const res = await post("/login", { email: "ana@x.co", password: "anything-at-all" });
    expect(res.status).toBe(401);
    expect(res.body.code).toBe("USE_FACEBOOK");
  });
});

describe("forgot / reset password", () => {
  it("answers identically but only mails accounts that have a password", async () => {
    prisma.user.findFirst.mockResolvedValueOnce(null);
    const unknown = await post("/forgot-password", { email: "no@x.co" });
    prisma.user.findFirst.mockResolvedValueOnce(user({ passwordHash: null, facebookId: "fb1" }));
    const oauth = await post("/forgot-password", { email: "fb@x.co" });
    prisma.user.findFirst.mockResolvedValueOnce(user());
    const normal = await post("/forgot-password", { email: "ana@x.co" });
    await vi.waitFor(() => expect(tokens.sendPasswordResetEmail).toHaveBeenCalledTimes(1));

    expect(unknown).toEqual(oauth);
    expect(oauth).toEqual(normal);
  });

  it("rejects a bad token and a weak password without touching the account", async () => {
    tokens.consumeToken.mockResolvedValue(null);
    expect((await post("/reset-password", { token: "x", password: "long-enough-pw" })).status).toBe(400);
    expect((await post("/reset-password", { token: "x", password: "short" })).status).toBe(400);
    expect(tokens.consumeToken).toHaveBeenCalledTimes(1); // weak password never burns the token
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it("sets the password, ends old sessions and verifies the address", async () => {
    tokens.consumeToken.mockResolvedValue("u1");
    prisma.user.findUnique.mockResolvedValue(user({ emailVerifiedAt: null }));
    prisma.user.update.mockResolvedValue(user());
    const res = await post("/reset-password", { token: "good", password: "brand-new-pass" });

    expect(res.status).toBe(200);
    const { data } = prisma.user.update.mock.calls[0][0];
    expect(data.tokenVersion).toEqual({ increment: 1 });
    expect(data.emailVerifiedAt).toBeInstanceOf(Date);
    expect(await bcrypt.compare("brand-new-pass", data.passwordHash)).toBe(true);
  });
});

describe("sign-in link for Facebook-only accounts", () => {
  const fbUser = (over: object = {}) => user({ passwordHash: null, facebookId: "fb1", ...over });

  it("mails a link only to verified, real, password-less accounts", async () => {
    prisma.user.findFirst.mockResolvedValueOnce(user()); // has a password
    prisma.user.findFirst.mockResolvedValueOnce(fbUser({ emailVerifiedAt: null }));
    prisma.user.findFirst.mockResolvedValueOnce(fbUser({ email: "fb_1@kausap.ai" }));
    prisma.user.findFirst.mockResolvedValueOnce(fbUser());
    const replies = [];
    for (const email of ["a@x.co", "b@x.co", "fb_1@kausap.ai", "ana@x.co"]) {
      replies.push(await post("/login-link", { email }));
    }
    await vi.waitFor(() => expect(tokens.sendLoginLinkEmail).toHaveBeenCalledTimes(1));
    expect(new Set(replies.map((r) => JSON.stringify(r))).size).toBe(1);
  });

  it("signs in once with a valid link and rejects a bad one", async () => {
    tokens.consumeToken.mockResolvedValueOnce("u1");
    prisma.user.findUnique.mockResolvedValue(fbUser());
    const ok = await post("/login-link/verify", { token: "good" });
    expect(ok.status).toBe(200);
    expect(ok.cookie).toMatch(/^kausap_session=/);
    expect(ok.body.user.hasPassword).toBe(false);

    tokens.consumeToken.mockResolvedValueOnce(null);
    expect((await post("/login-link/verify", { token: "used" })).status).toBe(400);
  });
});

describe("password and profile for Facebook-only accounts", () => {
  it("cannot add a password", async () => {
    prisma.user.findUnique.mockResolvedValue(user({ passwordHash: null, facebookId: "fb1" }));
    const res = await post("/password", { newPassword: "long-enough-pw" }, "PUT");
    expect(res.status).toBe(400);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it("cannot change its Facebook-managed email", async () => {
    prisma.user.findUnique.mockResolvedValue(user({ passwordHash: null, facebookId: "fb1" }));
    const res = await post("/profile", { name: "Ana", email: "other@x.co" }, "PUT");
    expect(res.status).toBe(400);
  });
});

describe("password and profile for email accounts", () => {
  it("needs the current password to change email, then re-verifies", async () => {
    prisma.user.findUnique.mockResolvedValue(user());
    prisma.user.findFirst.mockResolvedValue(null);
    expect((await post("/profile", { name: "Ana", email: "new@x.co" }, "PUT")).status).toBe(400);

    prisma.user.update.mockResolvedValue(user({ email: "new@x.co", emailVerifiedAt: null }));
    const ok = await post(
      "/profile",
      { name: "Ana", email: "new@x.co", currentPassword: "correct-horse" },
      "PUT",
    );
    expect(ok.status).toBe(200);
    expect(prisma.user.update.mock.calls[0][0].data).toMatchObject({
      email: "new@x.co",
      emailVerifiedAt: null,
    });
    expect(tokens.sendVerificationEmail).toHaveBeenCalledOnce();
  });

  it("changing the password bumps tokenVersion and returns a fresh token", async () => {
    prisma.user.findUnique.mockResolvedValue(user());
    prisma.user.update.mockResolvedValue(user({ tokenVersion: 1 }));
    const res = await post(
      "/password",
      { currentPassword: "correct-horse", newPassword: "another-long-one" },
      "PUT",
    );
    expect(res.status).toBe(200);
    expect(res.cookie).toMatch(/^kausap_session=/);
    expect(prisma.user.update.mock.calls[0][0].data.tokenVersion).toEqual({ increment: 1 });
  });

  it("returns 409 when a concurrent email change hits P2002", async () => {
    prisma.user.findUnique.mockResolvedValue(user());
    prisma.user.findFirst.mockResolvedValue(null);
    prisma.user.update.mockRejectedValue({ code: "P2002" });

    const res = await post(
      "/profile",
      { name: "Ana", email: "taken@x.co", currentPassword: "correct-horse" },
      "PUT",
    );
    expect(res.status).toBe(409);
  });
});

describe("facebook sign-in", () => {
  it("rejects a token that was issued to a different app", async () => {
    meta.isTokenForThisApp.mockResolvedValue(false);
    const res = await post("/facebook", { accessToken: "foreign" });
    expect(res.status).toBe(401);
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  const stubFacebook = (profile: object, accounts: object[] = []) =>
    vi.stubGlobal(
      "fetch",
      ((url: string, init?: any) => {
        if (String(url).startsWith("https://graph.facebook.com")) {
          const body = String(url).includes("/me/accounts") ? { data: accounts } : profile;
          return Promise.resolve({ ok: true, json: async () => body });
        }
        return realFetch(url, init);
      }) as any,
    );
  const realFetch = globalThis.fetch;

  it("takes over an unverified password account: password gone, sessions ended", async () => {
    stubFacebook({ id: "fb1", name: "Ana", email: "ana@x.co" });
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.user.findFirst.mockResolvedValue(user({ emailVerifiedAt: null }));
    prisma.user.update.mockImplementation(async ({ data }: any) =>
      user({ passwordHash: null, facebookId: "fb1", emailVerifiedAt: new Date(), ...({} as any), workspace: { plan: "STARTER" } }),
    );

    const res = await post("/facebook", { accessToken: "t" });
    vi.stubGlobal("fetch", realFetch);

    expect(res.status).toBe(200);
    const { data } = prisma.user.update.mock.calls[0][0];
    expect(data).toMatchObject({ facebookId: "fb1", passwordHash: null, tokenVersion: { increment: 1 } });
    expect(res.body.user.hasPassword).toBe(false);
  });

  it("keeps the password when linking an already verified account", async () => {
    stubFacebook({ id: "fb1", name: "Ana", email: "ana@x.co" });
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.user.findFirst.mockResolvedValue(user());
    prisma.user.update.mockResolvedValue({ ...user({ facebookId: "fb1" }), workspace: { plan: "STARTER" } });

    const res = await post("/facebook", { accessToken: "t" });
    vi.stubGlobal("fetch", realFetch);

    expect(res.status).toBe(200);
    expect(prisma.user.update.mock.calls[0][0].data).toEqual({ facebookId: "fb1" });
  });

  it("creates new Facebook accounts with no password, verified only if Facebook gave an email", async () => {
    stubFacebook({ id: "fb2", name: "Bo" });
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.workspace.create.mockResolvedValue({ id: "w2", plan: "STARTER" });
    prisma.user.create.mockImplementation(async ({ data }: any) => user({ ...data, id: "u2" }));

    const res = await post("/facebook", { accessToken: "t" });
    vi.stubGlobal("fetch", realFetch);

    const { data } = prisma.user.create.mock.calls[0][0];
    expect(data.passwordHash).toBeNull();
    expect(data.emailVerifiedAt).toBeNull();
    expect(data.email).toBe("fb_fb2@kausap.ai");
    expect(res.body.user.hasPassword).toBe(false);
  });

  it("does not subscribe or save pages for STARTER or expired PRO, and subscribes only eligible PRO pages", async () => {
    const pages = [
      { id: "p_other", name: "Other", access_token: "tok1" },
      { id: "p_new", name: "Mine", access_token: "tok2" },
    ];
    stubFacebook({ id: "fb1", name: "Ana", email: "ana@x.co" }, pages);
    prisma.user.findUnique.mockResolvedValue({ ...user({ facebookId: "fb1" }), workspace: { plan: "PRO" } });
    prisma.connectedPage.findUnique
      .mockResolvedValueOnce({ workspaceId: "w_other" })
      .mockResolvedValueOnce(null);
    limits.getActiveWorkspacePlan.mockResolvedValueOnce({ plan: "STARTER" });

    const starterRes = await post("/facebook", { accessToken: "t" });
    expect(starterRes.status).toBe(200);
    expect(meta.subscribePage).not.toHaveBeenCalled();
    expect(meta.savePage).not.toHaveBeenCalled();

    prisma.connectedPage.findUnique
      .mockResolvedValueOnce({ workspaceId: "w_other" })
      .mockResolvedValueOnce(null);
    limits.getActiveWorkspacePlan.mockResolvedValueOnce({ plan: "PRO" });
    meta.savePage.mockResolvedValue({ id: "cp1", pageId: "p_new", pageName: "Mine" });

    const proRes = await post("/facebook", { accessToken: "t" });
    vi.stubGlobal("fetch", realFetch);

    expect(proRes.status).toBe(200);
    expect(meta.subscribePage).toHaveBeenCalledTimes(1);
    expect(meta.subscribePage).toHaveBeenCalledWith("p_new", "tok2");
    expect(meta.savePage).toHaveBeenCalledTimes(1);
  });
});
