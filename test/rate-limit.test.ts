import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  RATE_LIMITS,
  clientIp,
  createMemoryRateLimiter,
  createSqlRateLimiter,
  rateLimitHeaders,
} from "../src/lib/rate-limit.ts";
import { createPgliteSql } from "./helpers.ts";

describe("clientIp", () => {
  it("prefers x-vercel-forwarded-for and takes the first hop", () => {
    const headers = new Headers({
      "x-forwarded-for": "1.1.1.1, 2.2.2.2",
      "x-vercel-forwarded-for": "9.9.9.9",
    });
    assert.equal(clientIp(headers), "9.9.9.9");
  });

  it("falls back through the usual headers", () => {
    assert.equal(clientIp(new Headers({ "x-forwarded-for": " 8.8.8.8, 1.1.1.1 " })), "8.8.8.8");
    assert.equal(clientIp({ "x-real-ip": "7.7.7.7" }), "7.7.7.7");
    assert.equal(clientIp({}), "unknown");
  });
});

describe("memory rate limiter", () => {
  it("allows up to max hits in a window and then blocks", async () => {
    const limiter = createMemoryRateLimiter({ windowMs: 1_000, max: 3 });
    const now = 1_000_000;
    assert.equal((await limiter.hit("a", { now })).ok, true);
    assert.equal((await limiter.hit("a", { now: now + 1 })).ok, true);
    const third = await limiter.hit("a", { now: now + 2 });
    assert.equal(third.ok, true);
    assert.equal(third.remaining, 0);
    const blocked = await limiter.hit("a", { now: now + 3 });
    assert.equal(blocked.ok, false);
    if (!blocked.ok) assert.ok(blocked.retryAfterMs > 0);
  });

  it("tracks keys independently and resets after the window", async () => {
    const limiter = createMemoryRateLimiter({ windowMs: 100, max: 1 });
    const now = 5_000;
    assert.equal((await limiter.hit("ip-1", { now })).ok, true);
    assert.equal((await limiter.hit("ip-2", { now })).ok, true);
    assert.equal((await limiter.hit("ip-1", { now: now + 10 })).ok, false);
    assert.equal((await limiter.hit("ip-1", { now: now + 100 })).ok, true);
  });

  it("sets Retry-After when blocked", () => {
    const decision = { ok: false as const, remaining: 0, retryAfterMs: 1500 };
    const headers = rateLimitHeaders(decision, RATE_LIMITS.statsUser);
    assert.equal(headers["Retry-After"], "2");
    assert.equal(headers["X-RateLimit-Limit"], String(RATE_LIMITS.statsUser.max));
  });
});

describe("sql rate limiter on pglite", () => {
  it("persists counts across limiter instances (serverless-safe)", async () => {
    const { sql, close } = await createPgliteSql();
    try {
      const rule = { windowMs: 60_000, max: 2 };
      const a = createSqlRateLimiter(sql, rule);
      const now = Date.now();
      assert.equal((await a.hit("stats:user:u1", { now })).ok, true);
      const b = createSqlRateLimiter(sql, rule);
      assert.equal((await b.hit("stats:user:u1", { now: now + 5 })).ok, true);
      const blocked = await b.hit("stats:user:u1", { now: now + 10 });
      assert.equal(blocked.ok, false);
    } finally {
      await close();
    }
  });
});
