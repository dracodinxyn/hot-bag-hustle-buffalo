import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { memoryAdapter } from "better-auth/adapters/memory";
import { authGuardEnabled, authGuardKey, authRouteRule } from "../src/lib/auth-guard.ts";
import { createAuth } from "../src/lib/auth.ts";
import { createScoresHandler } from "../src/lib/handlers.ts";
import { getSessionUser } from "../src/lib/http.ts";
import { RATE_LIMITS, createMemoryRateLimiter } from "../src/lib/rate-limit.ts";
import { fakeReq, fakeRes, testWorld } from "./game-helpers.ts";

describe("auth route rate-limit guard", () => {
  it("maps sign-up / sign-in / reset POSTs to per-IP rules and ignores the rest", () => {
    assert.equal(authRouteRule("POST", "/api/auth/sign-up/email")?.rule, RATE_LIMITS.authSignUpIp);
    assert.equal(authRouteRule("POST", "/api/auth/sign-in/email?x=1")?.rule, RATE_LIMITS.authSignInIp);
    assert.equal(authRouteRule("POST", "/api/auth/sign-in/social")?.name, "sign-in");
    assert.equal(authRouteRule("POST", "/api/auth/forget-password")?.name, "reset");
    assert.equal(authRouteRule("POST", "/api/auth/reset-password/")?.name, "reset");
    assert.equal(authRouteRule("GET", "/api/auth/get-session"), null);
    assert.equal(authRouteRule("GET", "/api/auth/sign-in/email"), null);
    assert.equal(authRouteRule("POST", "/api/auth/sign-out"), null);
  });

  it("blocks an IP after the sign-in budget while other IPs keep going", async () => {
    const route = authRouteRule("POST", "/api/auth/sign-in/email")!;
    const limiter = createMemoryRateLimiter(route.rule);
    const now = 1_000;
    for (let i = 0; i < route.rule.max; i++) assert.equal((await limiter.hit(authGuardKey(route, "1.2.3.4"), { now })).ok, true);
    assert.equal((await limiter.hit(authGuardKey(route, "1.2.3.4"), { now })).ok, false);
    assert.equal((await limiter.hit(authGuardKey(route, "5.6.7.8"), { now })).ok, true);
    assert.notEqual(authGuardKey(route, "1.2.3.4"), authGuardKey(authRouteRule("POST", "/api/auth/sign-up/email")!, "1.2.3.4"));
  });

  it("is on unless AUTH_RATE_LIMIT=off", () => {
    assert.equal(authGuardEnabled(() => undefined), true);
    assert.equal(authGuardEnabled((k) => (k === "AUTH_RATE_LIMIT" ? "off" : undefined)), false);
  });
});

const AUTH_ENV_KEYS = ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "BETTER_AUTH_SECRET"] as const;
function withEnv<T>(values: Partial<Record<(typeof AUTH_ENV_KEYS)[number], string | undefined>>, fn: () => T): T {
  const saved = Object.fromEntries(AUTH_ENV_KEYS.map((k) => [k, process.env[k]]));
  for (const k of AUTH_ENV_KEYS) {
    if (values[k] === undefined) delete process.env[k];
    else process.env[k] = values[k];
  }
  const restore = () => {
    for (const k of AUTH_ENV_KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  };
  try {
    const out = fn();
    if (out instanceof Promise) return out.finally(restore) as T;
    restore();
    return out;
  } catch (e) {
    restore();
    throw e;
  }
}
const TEST_SECRET = "test-only-secret-not-used-anywhere-0123456789abcdef";

describe("real Better Auth session → protected score submit", () => {
  it("email sign-up hashes the password, issues a session cookie, and only that cookie can submit", () => withEnv({ BETTER_AUTH_SECRET: TEST_SECRET }, async () => {
    const db = { user: [] as any[], session: [] as any[], account: [] as any[], verification: [] as any[], rateLimit: [] as any[] };
    const auth = createAuth({ database: memoryAdapter(db) });
    (globalThis as any).__hbhAuth__ = auth; // getSessionUser() uses the singleton
    try {
      const signUp = await auth.handler(
        new Request("http://localhost:3000/api/auth/sign-up/email", {
          method: "POST",
          headers: { "content-type": "application/json", origin: "http://localhost:3000" },
          body: JSON.stringify({ name: "Wing King", email: "wings@example.test", password: "beef-on-weck-42" }),
        }),
      );
      assert.equal(signUp.status, 200, await signUp.clone().text());
      const stored = db.account.find((a) => a.providerId === "credential");
      assert.ok(stored?.password);
      assert.notEqual(stored.password, "beef-on-weck-42", "password must be hashed");

      const setCookies = signUp.headers.getSetCookie();
      const cookie = setCookies.map((c) => c.split(";")[0]).join("; ");
      assert.match(cookie, /__Host-hbh-auth\.session_token=/);

      const w = testWorld();
      w.deps.getUser = getSessionUser; // the production session check
      const handler = createScoresHandler(w.deps);
      const body = { stats: { total_cash_earned: 50, total_wealth: 40, cars_count: 1, current_rate: 1 }, play_time_seconds: 10 };

      const okRes = fakeRes();
      await handler(fakeReq({ method: "POST", url: "/api/scores", body, headers: { cookie } }), okRes);
      assert.equal(okRes.statusCode, 200, JSON.stringify(okRes.body));
      assert.equal(okRes.body.entry.display_name, "Wing King");

      const forged = fakeRes();
      await handler(fakeReq({ method: "POST", url: "/api/scores", body, headers: { cookie: "__Host-hbh-auth.session_token=forged.token" } }), forged);
      assert.equal(forged.statusCode, 401);
      assert.equal(forged.body.code, "NOT_SIGNED_IN");

      const none = fakeRes();
      await handler(fakeReq({ method: "POST", url: "/api/scores", body }), none);
      assert.equal(none.statusCode, 401);
    } finally {
      delete (globalThis as any).__hbhAuth__;
    }
  }));

  it("Google provider is omitted when env is missing, enabled when both are set", () => {
    const mk = () => createAuth({ database: memoryAdapter({ user: [], session: [], account: [], verification: [] }) });
    withEnv({ BETTER_AUTH_SECRET: TEST_SECRET }, () => {
      assert.equal((mk().options as any).socialProviders?.google, undefined);
    });
    withEnv({ BETTER_AUTH_SECRET: TEST_SECRET, GOOGLE_CLIENT_ID: "fake-id" }, () => {
      assert.equal((mk().options as any).socialProviders?.google, undefined, "half-configured stays off");
    });
    withEnv({ BETTER_AUTH_SECRET: TEST_SECRET, GOOGLE_CLIENT_ID: "fake-id", GOOGLE_CLIENT_SECRET: "fake-secret" }, () => {
      assert.equal((mk().options as any).socialProviders?.google?.clientId, "fake-id");
    });
  });
});
