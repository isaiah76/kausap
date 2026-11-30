import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import express from "express";
import type { Server } from "http";
import { createIdempotency, type IdempotencyStore } from "../middleware/idempotency.js";

function memoryStore(): IdempotencyStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    async claim(id, value) {
      if (data.has(id)) return false;
      data.set(id, value);
      return true;
    },
    async get(id) {
      return data.get(id) ?? null;
    },
    async set(id, value) {
      data.set(id, value);
    },
    async del(id) {
      data.delete(id);
    },
  };
}

let store: ReturnType<typeof memoryStore>;
let runs = 0;
let release: () => void;
let server: Server;
let base: string;

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use((req: any, _res, next) => {
    const user = req.header("x-user");
    if (user) req.user = { userId: user };
    next();
  });
  app.use((req, res, next) => createIdempotency(store)(req as any, res, next));
  app.post("/create", async (req, res) => {
    runs++;
    if (req.body.slow) await new Promise<void>((r) => (release = r));
    if (req.body.fail) return res.status(500).json({ error: "boom" });
    res.status(201).json({ n: runs });
  });
  await new Promise<void>((r) => (server = app.listen(0, r)));
  base = `http://127.0.0.1:${(server.address() as any).port}`;
});
afterAll(() => server.close());
beforeEach(() => {
  store = memoryStore();
  runs = 0;
});

const post = (key: string | null, body: object = {}, user = "u1") =>
  fetch(`${base}/create`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-user": user,
      ...(key ? { "Idempotency-Key": key } : {}),
    },
    body: JSON.stringify(body),
  });

// The close handler stores the result just after the response ends.
const settle = () => new Promise((r) => setTimeout(r, 20));

describe("idempotency middleware", () => {
  it("runs the handler once and replays the response regardless of key order", async () => {
    const first = await post("key-aaaaaaaa", { a: 1, b: 2 });
    await settle();
    const second = await post("key-aaaaaaaa", { b: 2, a: 1 });
    expect(first.status).toBe(201);
    expect(await first.json()).toEqual({ n: 1 });
    expect(second.status).toBe(201);
    expect(second.headers.get("Idempotent-Replay")).toBe("true");
    expect(await second.json()).toEqual({ n: 1 });
    expect(runs).toBe(1);
  });

  it("answers 409 to a duplicate while the first is still running", async () => {
    const slow = post("key-bbbbbbbb", { slow: true });
    await settle();
    const dup = await post("key-bbbbbbbb", { slow: true });
    expect(dup.status).toBe(409);
    expect((await dup.json()).code).toBe("IDEMPOTENCY_IN_PROGRESS");
    release();
    expect((await slow).status).toBe(201);
    expect(runs).toBe(1);
  });

  it("returns 422 when reusing a key with a different payload", async () => {
    await post("key-eeeeeeee", { amount: 100 });
    await settle();
    const conflict = await post("key-eeeeeeee", { amount: 200 });
    expect(conflict.status).toBe(422);
    expect((await conflict.json()).code).toBe("IDEMPOTENCY_KEY_CONFLICT");
    expect(runs).toBe(1);
  });

  it("lets a retry run after a failure", async () => {
    expect((await post("key-cccccccc", { fail: true })).status).toBe(500);
    await settle();
    expect((await post("key-cccccccc")).status).toBe(201);
    expect(runs).toBe(2);
  });

  it("scopes keys per user", async () => {
    await post("key-dddddddd", {}, "u1");
    await settle();
    const other = await post("key-dddddddd", {}, "u2");
    expect(other.headers.get("Idempotent-Replay")).toBeNull();
    expect(runs).toBe(2);
  });

  it("passes through without a key and rejects a malformed one", async () => {
    await post(null);
    await post(null);
    expect(runs).toBe(2);
    expect((await post("short")).status).toBe(400);
    expect(runs).toBe(2);
  });
});
