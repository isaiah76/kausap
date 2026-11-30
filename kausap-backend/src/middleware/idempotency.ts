import type { Response, NextFunction } from "express";
import type { AuthRequest } from "./auth.js";

// Lets a client retry a creating request (double click, flaky network) without
// doing the work twice: the first attempt's response is stored under the
// client's Idempotency-Key and replayed for repeats.
// shortcut: the request body is not hashed, so reusing a key with a different
// body replays the first response; add a body hash if keys ever come from third parties.

export interface IdempotencyStore {
  /** Reserves the id; false if someone already holds it. */
  claim(id: string, ttlSeconds: number): Promise<boolean>;
  get(id: string): Promise<string | null>;
  set(id: string, value: string, ttlSeconds: number): Promise<void>;
  del(id: string): Promise<void>;
}

const PENDING = "pending";
const PENDING_TTL = 60;
const RESULT_TTL = 24 * 60 * 60;
const KEY_FORMAT = /^[\w-]{8,128}$/;

export function createIdempotency(store: IdempotencyStore) {
  return async (req: AuthRequest, res: Response, next: NextFunction): Promise<any> => {
    const key = req.header("Idempotency-Key");
    const userId = req.user?.userId;
    if (!key || !userId) return next(); // old clients and unauthenticated routes behave as before

    if (!KEY_FORMAT.test(key)) {
      return res.status(400).json({ error: "Invalid Idempotency-Key", code: "INVALID_IDEMPOTENCY_KEY" });
    }

    const id = `idem:${userId}:${req.method}:${req.baseUrl}${req.path}:${key}`;

    try {
      if (!(await store.claim(id, PENDING_TTL))) {
        const saved = await store.get(id);
        if (saved === null || saved === PENDING) {
          return res.status(409).json({
            error: "This request is already being processed.",
            code: "IDEMPOTENCY_IN_PROGRESS",
          });
        }
        const { status, body } = JSON.parse(saved);
        return res.status(status).set("Idempotent-Replay", "true").json(body);
      }
    } catch (err) {
      // Redis trouble must not block the action; it just loses replay protection.
      console.error("Idempotency store error:", err);
      return next();
    }

    let body: unknown;
    const json = res.json.bind(res);
    res.json = (payload: unknown) => {
      body = payload;
      return json(payload);
    };

    // Only successes are remembered: after a failure the retry has to really run.
    res.on("close", () => {
      const done = res.statusCode >= 200 && res.statusCode < 300 && body !== undefined;
      const settle = done
        ? store.set(id, JSON.stringify({ status: res.statusCode, body }), RESULT_TTL)
        : store.del(id);
      settle.catch((err) => console.error("Idempotency store error:", err));
    });

    return next();
  };
}

// Redis is loaded on first use so tests and tooling can import this file without a connection.
const redisStore: IdempotencyStore = {
  async claim(id, ttl) {
    const { redisConnection } = await import("../queues/messageQueue.js");
    return (await redisConnection.set(id, PENDING, "EX", ttl, "NX")) === "OK";
  },
  async get(id) {
    const { redisConnection } = await import("../queues/messageQueue.js");
    return redisConnection.get(id);
  },
  async set(id, value, ttl) {
    const { redisConnection } = await import("../queues/messageQueue.js");
    await redisConnection.set(id, value, "EX", ttl);
  },
  async del(id) {
    const { redisConnection } = await import("../queues/messageQueue.js");
    await redisConnection.del(id);
  },
};

export const idempotent = createIdempotency(redisStore);
