import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ERRORS } from "../src/lib/errors.ts";
import { createScoresHandler } from "../src/lib/handlers.ts";
import { RATE_LIMITS } from "../src/lib/rate-limit.ts";
import { RESET_COOLDOWN_MS } from "../src/lib/scores.ts";
import { MIN, fakeReq, fakeRes, testWorld, type TestWorld } from "./game-helpers.ts";

const good = { total_wealth: 400, total_cash_earned: 800, miles_driven: 3, drivers_count: 1, cars_count: 1, current_rate: 5, missions_completed: 2 };

async function post(w: TestWorld, body: unknown, opts: { user?: string | null; ip?: string; method?: string } = {}) {
  const res = fakeRes();
  await createScoresHandler(w.deps)(
    fakeReq({ method: opts.method ?? "POST", url: "/api/scores", body, user: opts.user === undefined ? "u1" : opts.user, headers: { "x-forwarded-for": opts.ip ?? "10.0.0.1" } }),
    res,
  );
  return res;
}

describe("POST /api/scores: auth", () => {
  it("requires a valid session (401 NOT_SIGNED_IN) and writes nothing", async () => {
    const w = testWorld();
    const res = await post(w, { stats: good, play_time_seconds: 60 }, { user: null });
    assert.equal(res.statusCode, 401);
    assert.equal(res.body.code, "NOT_SIGNED_IN");
    assert.equal(typeof res.body.message, "string");
    assert.equal(w.db.live.size, 0);
  });

  it("rejects non-POST with METHOD_NOT_ALLOWED", async () => {
    const w = testWorld();
    const res = await post(w, null, { method: "GET" });
    assert.equal(res.statusCode, 405);
    assert.equal(res.body.code, "METHOD_NOT_ALLOWED");
  });

  it("accepts a valid submit for the session user only (body can't pick the user)", async () => {
    const w = testWorld();
    const res = await post(w, { stats: good, play_time_seconds: 60, user_id: "someone-else" } as unknown);
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    assert.equal(res.body.ok, true);
    assert.equal(res.body.entry.total_cash_earned, 800);
    assert.ok(w.db.live.has("u1"));
    assert.equal(w.db.live.has("someone-else"), false);
  });
});

describe("POST /api/scores: validation codes", () => {
  const cases: Array<[string, unknown, string, number]> = [
    ["array body", [], "BAD_JSON", 400],
    ["missing stats", { play_time_seconds: 1 }, "STATS_REQUIRED", 400],
    ["missing play time", { stats: good }, "STATS_REQUIRED", 400],
    ["unknown stat", { stats: { ...good, cheat_mode: 1 }, play_time_seconds: 1 }, "UNKNOWN_FIELD", 400],
    ["string number", { stats: { ...good, total_wealth: "400" }, play_time_seconds: 1 }, "NOT_A_NUMBER", 400],
    ["fractional driver", { stats: { ...good, drivers_count: 1.5 }, play_time_seconds: 1 }, "NOT_AN_INTEGER", 400],
    ["negative", { stats: { ...good, miles_driven: -1 }, play_time_seconds: 1 }, "OUT_OF_BOUNDS", 422],
    ["over cap", { stats: { ...good, total_wealth: 1e16 }, play_time_seconds: 1 }, "OUT_OF_BOUNDS", 422],
    ["bad play time", { stats: good, play_time_seconds: -5 }, "OUT_OF_BOUNDS", 422],
    ["huge first submit", { stats: { ...good, total_cash_earned: 1e12, total_wealth: 1e12 }, play_time_seconds: 30 }, "GROWTH_TOO_FAST", 422],
    ["wealth > earnings", { stats: { ...good, total_wealth: 50_000 }, play_time_seconds: 30 }, "IMPOSSIBLE_STATS", 422],
  ];
  for (const [name, body, code, status] of cases) {
    it(`${name} → ${code}`, async () => {
      const w = testWorld();
      const res = await post(w, body);
      assert.equal(res.body.code, code, JSON.stringify(res.body));
      assert.equal(res.statusCode, status);
      assert.equal(res.body.message, ERRORS[code as keyof typeof ERRORS].message);
      assert.equal(w.db.live.size, 0, "rejected submits write nothing");
    });
  }
});

describe("POST /api/scores: monotonic + growth vs server time", () => {
  it("rejects drops in lifetime stats (409) and keeps the stored row", async () => {
    const w = testWorld();
    assert.equal((await post(w, { stats: good, play_time_seconds: 60 })).statusCode, 200);
    w.advance(MIN);
    const res = await post(w, { stats: { ...good, miles_driven: 1 }, play_time_seconds: 120 });
    assert.equal(res.statusCode, 409);
    assert.equal(res.body.code, "STAT_WENT_BACKWARDS");
    assert.equal(res.body.field, "miles_driven");
    assert.equal(w.db.live.get("u1")!.miles_driven, 3);
  });

  it("rejects growth too fast for elapsed server time, then accepts the same numbers later", async () => {
    const w = testWorld();
    await post(w, { stats: good, play_time_seconds: 60 });
    const big = { stats: { ...good, total_cash_earned: 200_000, total_wealth: 150_000 }, play_time_seconds: 90 };
    w.advance(5_000);
    const early = await post(w, big);
    assert.equal(early.statusCode, 422);
    assert.equal(early.body.code, "GROWTH_TOO_FAST");
    w.advance(2 * MIN);
    const later = await post(w, { ...big, play_time_seconds: 180 });
    assert.equal(later.statusCode, 200, JSON.stringify(later.body));
  });

  it("partial payloads overlay the previous row", async () => {
    const w = testWorld();
    await post(w, { stats: good, play_time_seconds: 60 });
    w.advance(MIN);
    const res = await post(w, { stats: { miles_driven: 4 }, play_time_seconds: 120 });
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.entry.total_cash_earned, 800);
    assert.equal(res.body.entry.miles_driven, 4);
  });

  it("explicit reset zeroes the run; reset again within an hour is refused", async () => {
    const w = testWorld();
    await post(w, { stats: good, play_time_seconds: 60 });
    w.advance(MIN);
    const reset = await post(w, { reset: true });
    assert.equal(reset.statusCode, 200);
    assert.equal(reset.body.reset, true);
    assert.equal(w.db.live.get("u1")!.total_cash_earned, 0);
    // After reset lower numbers are fine.
    w.advance(MIN);
    assert.equal((await post(w, { stats: { total_cash_earned: 10, cars_count: 1, current_rate: 1 }, play_time_seconds: 5 })).statusCode, 200);
    const again = await post(w, { reset: true });
    assert.equal(again.statusCode, 429);
    assert.equal(again.body.code, "RESET_TOO_SOON");
    w.advance(RESET_COOLDOWN_MS);
    assert.equal((await post(w, { reset: true })).statusCode, 200);
  });

  it("concurrent submits for one user are serialized (no lost update / double-credit)", async () => {
    const w = testWorld();
    await post(w, { stats: good, play_time_seconds: 60 });
    w.advance(MIN);
    const results = await Promise.all([
      post(w, { stats: { ...good, total_cash_earned: 900 }, play_time_seconds: 100 }),
      post(w, { stats: { ...good, total_cash_earned: 850 }, play_time_seconds: 90 }),
    ]);
    const codes = results.map((r) => r.statusCode).sort();
    assert.deepEqual(codes, [200, 409]); // the second, lower one is a rewind
    assert.equal(w.db.live.get("u1")!.total_cash_earned, 900);
  });
});

describe("POST /api/scores: rate limits", () => {
  it("per user", async () => {
    const w = testWorld();
    const max = RATE_LIMITS.statsUser.max;
    for (let i = 0; i < max; i++) {
      const r = await post(w, { stats: good, play_time_seconds: 60 + i }, { ip: `10.9.0.${i}` });
      assert.equal(r.statusCode, 200, JSON.stringify(r.body));
    }
    const blocked = await post(w, { stats: good, play_time_seconds: 200 }, { ip: "10.9.1.1" });
    assert.equal(blocked.statusCode, 429);
    assert.equal(blocked.body.code, "RATE_LIMITED");
    assert.ok(Number(blocked.headersOut["retry-after"]) > 0);
    assert.ok(blocked.body.retry_after_seconds > 0);
    // Another user is unaffected.
    assert.equal((await post(w, { stats: good, play_time_seconds: 60 }, { user: "u2", ip: "10.9.1.2" })).statusCode, 200);
    // Window passes.
    w.advance(RATE_LIMITS.statsUser.windowMs);
    assert.equal((await post(w, { stats: good, play_time_seconds: 150 }, { ip: "10.9.1.3" })).statusCode, 200);
  });

  it("per IP, checked before the session (so anonymous floods are cheap to reject)", async () => {
    const w = testWorld();
    const max = RATE_LIMITS.statsIp.max;
    for (let i = 0; i < max; i++) await post(w, { stats: good, play_time_seconds: 60 }, { user: null, ip: "6.6.6.6" });
    const blocked = await post(w, { stats: good, play_time_seconds: 60 }, { user: "u9", ip: "6.6.6.6" });
    assert.equal(blocked.statusCode, 429);
    assert.equal(blocked.body.code, "RATE_LIMITED");
    assert.equal((await post(w, { stats: good, play_time_seconds: 60 }, { user: "u9", ip: "6.6.6.7" })).statusCode, 200);
  });
});
