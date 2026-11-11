/** Shared fakes for handler-level tests (fake req/res, clock, limiter factory). */
import type { HandlerDeps } from "../src/lib/handlers.ts";
import type { NodeReq, NodeRes, SessionUser } from "../src/lib/http.ts";
import { createMemoryGameDb, type MemoryGameDb } from "../src/lib/memory-store.ts";
import { type RateLimitRule, type RateLimiter, createMemoryRateLimiter } from "../src/lib/rate-limit.ts";

export type FakeRes = NodeRes & { body: any; headersOut: Record<string, string> };

export function fakeReq(opts: { method?: string; url?: string; body?: unknown; headers?: Record<string, string>; user?: string | null }): NodeReq {
  const headers: Record<string, string> = { host: "localhost", "x-forwarded-for": "10.0.0.1", ...(opts.headers ?? {}) };
  if (opts.user) headers["x-test-user"] = opts.user;
  return { method: opts.method ?? "GET", url: opts.url ?? "/", headers, body: opts.body } as unknown as NodeReq;
}

export function fakeRes(): FakeRes {
  const res = {
    statusCode: 200,
    body: undefined as any,
    headersOut: {} as Record<string, string>,
    setHeader(k: string, v: string) {
      res.headersOut[k.toLowerCase()] = String(v);
    },
    end(text?: string) {
      res.body = text ? JSON.parse(text) : undefined;
    },
  };
  return res as unknown as FakeRes;
}

export function memoryLimiterFactory(): (rule: RateLimitRule) => RateLimiter {
  const byRule = new Map<RateLimitRule, RateLimiter>();
  return (rule) => {
    let l = byRule.get(rule);
    if (!l) byRule.set(rule, (l = createMemoryRateLimiter(rule)));
    return l;
  };
}

export type TestWorld = { db: MemoryGameDb; deps: HandlerDeps; clock: { now: number }; advance(ms: number): void };

/** Fake session: header x-test-user=<id> means "valid session for that user". */
export function testWorld(opts: { rebuildDelayMs?: number; startMs?: number } = {}): TestWorld {
  const db = createMemoryGameDb({ rebuildDelayMs: opts.rebuildDelayMs });
  const clock = { now: opts.startMs ?? Date.UTC(2026, 10, 10, 6, 0, 0) };
  const deps: HandlerDeps = {
    async getUser(req) {
      const id = req.headers["x-test-user"];
      return typeof id === "string" ? ({ id, name: `Driver ${id}`, email: `${id}@example.test` } as SessionUser) : null;
    },
    scores: db.scores,
    snapshot: db.snapshot,
    limiter: memoryLimiterFactory(),
    now: () => clock.now,
  };
  return { db, deps, clock, advance: (ms) => void (clock.now += ms) };
}

export const MIN = 60_000;
