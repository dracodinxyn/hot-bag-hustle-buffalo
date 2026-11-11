import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createLeaderboardHandler, createScoresHandler } from "../src/lib/handlers.ts";
import { SNAPSHOT_TTL_MS, viewLeaderboard, type SnapshotBackend } from "../src/lib/lazy-leaderboard.ts";
import { createMemoryRateLimiter, RATE_LIMITS } from "../src/lib/rate-limit.ts";
import { MIN, fakeReq, fakeRes, testWorld, type TestWorld } from "./game-helpers.ts";

async function submit(w: TestWorld, user: string, stats: Record<string, number>, play: number, ip = "10.0.0.1") {
  const res = fakeRes();
  await createScoresHandler(w.deps)(
    fakeReq({ method: "POST", url: "/api/scores", user, body: { stats, play_time_seconds: play }, headers: { "x-forwarded-for": ip } }),
    res,
  );
  return res;
}

async function view(w: TestWorld, opts: { user?: string; ip?: string; query?: string } = {}) {
  const res = fakeRes();
  await createLeaderboardHandler(w.deps)(
    fakeReq({ url: `/api/leaderboard${opts.query ?? ""}`, user: opts.user ?? null, headers: { "x-forwarded-for": opts.ip ?? "10.0.0.9" } }),
    res,
  );
  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  return res.body;
}

const small = (cash: number) => ({ total_cash_earned: cash, total_wealth: Math.floor(cash / 2), cars_count: 1, current_rate: 5 });

describe("lazy leaderboard: recompute only on view, at most every 5 min", () => {
  it("first view computes; views inside the TTL never recompute", async () => {
    const w = testWorld();
    assert.equal((await submit(w, "a", small(500), 10)).statusCode, 200);
    const first = await view(w);
    assert.equal(first.refresh, "refreshed");
    assert.equal(w.db.stats.rebuilds, 1);
    assert.equal(first.entries.length, 1);
    assert.equal(first.computed_at, new Date(w.clock.now).toISOString());

    for (let i = 0; i < 10; i++) {
      w.advance(20_000); // 200s total < 300s
      const again = await view(w, { ip: `10.1.0.${i}` });
      assert.equal(again.refresh, "fresh");
      assert.equal(again.computed_at, first.computed_at);
    }
    assert.equal(w.db.stats.rebuilds, 1);
  });

  it("stays frozen while nobody looks, no matter how much time or how many submits pass", async () => {
    const w = testWorld();
    await submit(w, "a", small(500), 10);
    await view(w);
    const computedAt = (await w.db.snapshot.readMeta()).computedAtMs;

    // Hours of submits with zero viewers.
    let cash = 500;
    for (let i = 0; i < 12; i++) {
      w.advance(10 * MIN);
      cash += 1000;
      assert.equal((await submit(w, "a", small(cash), 10 + (i + 1) * 600)).statusCode, 200);
      assert.equal((await submit(w, `p${i}`, small(100), 5)).statusCode, 200);
    }
    assert.equal(w.db.stats.rebuilds, 1, "submits must never recompute");
    assert.equal((await w.db.snapshot.readMeta()).computedAtMs, computedAt, "snapshot frozen while unviewed");

    // The first view after the TTL refreshes and sees everything.
    const fresh = await view(w);
    assert.equal(fresh.refresh, "refreshed");
    assert.equal(w.db.stats.rebuilds, 2);
    assert.equal(fresh.total_players, 13);
    assert.equal(fresh.entries[0].user_id, "a");
    assert.equal(fresh.entries[0].total_cash_earned, cash);
  });

  it("refreshes exactly at the 5-minute boundary, only when viewed", async () => {
    const w = testWorld();
    await submit(w, "a", small(500), 10);
    await view(w, { ip: "1.1.1.1" });
    w.advance(SNAPSHOT_TTL_MS - 1);
    assert.equal((await view(w, { ip: "2.2.2.2" })).refresh, "fresh");
    w.advance(1);
    const r = await view(w, { ip: "3.3.3.3" });
    assert.equal(r.refresh, "refreshed");
    assert.equal(w.db.stats.rebuilds, 2);
  });

  it("new submits are invisible until the next lazy refresh (stale snapshot is served)", async () => {
    const w = testWorld();
    await submit(w, "a", small(500), 10);
    await view(w);
    w.advance(MIN);
    await submit(w, "b", small(900), 20);
    const board = await view(w, { ip: "5.5.5.5" });
    assert.equal(board.total_players, 1);
    assert.deepEqual(board.entries.map((e: any) => e.user_id), ["a"]);
  });

  it("score submit responses read the snapshot rank without recomputing", async () => {
    const w = testWorld();
    await submit(w, "a", small(500), 10);
    assert.equal(w.db.stats.rebuilds, 0);
    await view(w);
    w.advance(10 * MIN); // snapshot now stale
    const res = await submit(w, "a", small(600), 20);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.snapshot_rank, 1);
    assert.equal(w.db.stats.rebuilds, 1);
  });
});

describe("lazy leaderboard: per-viewer refresh limit", () => {
  it("a viewer can force at most one recompute per 5 minutes; others still can", async () => {
    // Backend whose first rebuild fails, leaving the snapshot stale.
    const w = testWorld();
    await submit(w, "a", small(500), 10);
    const real = w.db.snapshot;
    let failNext = true;
    const flaky: SnapshotBackend = {
      ...real,
      async rebuild(now) {
        if (failNext) {
          failNext = false;
          throw new Error("neon hiccup");
        }
        return real.rebuild(now);
      },
    };
    w.deps.snapshot = flaky;

    const a1 = await view(w, { user: "viewerA", ip: "7.7.7.7" });
    assert.equal(a1.refresh, "failed");
    w.advance(1_000);
    const a2 = await view(w, { user: "viewerA", ip: "7.7.7.7" });
    assert.equal(a2.refresh, "viewer_cooldown", "same viewer can't force another recompute within 5 min");
    assert.equal(a2.stale, true);

    const b = await view(w, { user: "viewerB", ip: "7.7.7.7" });
    assert.equal(b.refresh, "refreshed", "a different viewer (session) can");

    w.advance(SNAPSHOT_TTL_MS);
    const a3 = await view(w, { user: "viewerA", ip: "7.7.7.7" });
    assert.equal(a3.refresh, "refreshed", "viewer A's window has passed");
  });

  it("signed-out viewers are keyed by IP", async () => {
    const w = testWorld();
    w.deps.snapshot = { ...w.db.snapshot, rebuild: async () => { throw new Error("down"); } };
    assert.equal((await view(w, { ip: "8.8.8.8" })).refresh, "failed");
    assert.equal((await view(w, { ip: "8.8.8.8" })).refresh, "viewer_cooldown");
    assert.equal((await view(w, { ip: "9.9.9.9" })).refresh, "failed");
  });

  it("cooldown is only consumed when a recompute is actually attempted", async () => {
    const w = testWorld();
    await submit(w, "a", small(500), 10);
    await view(w, { ip: "1.1.1.1" }); // refresh #1 by someone else
    for (let i = 0; i < 5; i++) assert.equal((await view(w, { user: "c", ip: "4.4.4.4" })).refresh, "fresh");
    w.advance(SNAPSHOT_TTL_MS);
    assert.equal((await view(w, { user: "c", ip: "4.4.4.4" })).refresh, "refreshed");
  });
});

describe("lazy leaderboard: concurrency", () => {
  it("many simultaneous stale views trigger exactly one recompute; the rest serve the old snapshot", async () => {
    const w = testWorld({ rebuildDelayMs: 25 });
    await submit(w, "a", small(500), 10);
    await view(w, { ip: "0.0.0.1" });
    w.advance(SNAPSHOT_TTL_MS + 1);
    await submit(w, "b", small(900), 20);

    const results = await Promise.all(Array.from({ length: 25 }, (_, i) => view(w, { ip: `20.0.0.${i}` })));
    const refreshed = results.filter((r) => r.refresh === "refreshed");
    const waiting = results.filter((r) => r.refresh === "in_progress");
    assert.equal(refreshed.length, 1);
    assert.equal(waiting.length, 24);
    assert.equal(w.db.stats.rebuilds, 2);
    for (const r of waiting) {
      assert.equal(r.stale, true);
      assert.equal(r.total_players, 1, "losers get the previous snapshot");
    }
    assert.equal(refreshed[0].total_players, 2);
  });

  it("an abandoned lock expires so the board can't freeze forever", async () => {
    const w = testWorld();
    await submit(w, "a", small(500), 10);
    assert.equal(await w.db.snapshot.tryClaimRefresh(w.clock.now, SNAPSHOT_TTL_MS, 30_000), true); // crashed refresher
    assert.equal((await view(w, { ip: "1.0.0.1" })).refresh, "in_progress");
    w.advance(30_000);
    assert.equal((await view(w, { ip: "1.0.0.2" })).refresh, "refreshed");
  });
});

describe("lazy leaderboard: sorts from the snapshot", () => {
  it("every sort option ranks from the same snapshot and includes computed_at", async () => {
    const w = testWorld();
    // a: richest; b: most miles; c: biggest fleet + rate; d: most missions
    await submit(w, "a", { total_cash_earned: 1500, total_wealth: 1400, cars_count: 1, current_rate: 5 }, 100);
    await submit(w, "b", { total_cash_earned: 300, total_wealth: 100, cars_count: 1, miles_driven: 9, current_rate: 4 }, 100);
    await submit(w, "c", { total_cash_earned: 200, total_wealth: 50, drivers_count: 4, cars_count: 3, current_rate: 40 }, 100);
    await submit(w, "d", { total_cash_earned: 100, total_wealth: 20, cars_count: 1, missions_completed: 5, current_rate: 1 }, 100);

    const expectTop: Record<string, string> = {
      "": "a",
      "?sort=wealth": "a",
      "?sort=total_wealth": "a",
      "?sort=cash": "a",
      "?sort=miles": "b",
      "?sort=drivers": "c",
      "?sort=cars": "c",
      "?sort=rate": "c",
      "?sort=missions": "d",
      "?sort=nonsense": "a",
    };
    let computedAt: string | null = null;
    for (const [query, top] of Object.entries(expectTop)) {
      const board = await view(w, { query, ip: "6.6.6.6" });
      assert.equal(board.entries[0].user_id, top, `top for ${query || "default"}`);
      assert.equal(board.entries[0].rank, 1);
      assert.ok(board.computed_at);
      computedAt ??= board.computed_at;
      assert.equal(board.computed_at, computedAt);
      for (const e of board.entries) {
        assert.equal("email" in e, false);
        for (const k of ["total_wealth", "total_cash_earned", "miles_driven", "drivers_count", "cars_count", "current_rate", "missions_completed"]) {
          assert.equal(typeof e[k], "number");
        }
      }
    }
    assert.equal(w.db.stats.rebuilds, 1);
  });

  it("limit is clamped and me is returned even off-page", async () => {
    const w = testWorld();
    for (let i = 0; i < 5; i++) await submit(w, `u${i}`, small(100 + i * 100), 100);
    const board = await view(w, { query: "?sort=cash&limit=2", user: "u0" });
    assert.equal(board.entries.length, 2);
    assert.equal(board.limit, 2);
    assert.equal(board.me.user_id, "u0");
    assert.equal(board.me.rank, 5);
    const big = await view(w, { query: "?limit=9999" });
    assert.equal(big.limit, 100);
  });

  it("empty board before any submit: computed but empty", async () => {
    const w = testWorld();
    const board = await view(w);
    assert.deepEqual(board.entries, []);
    assert.equal(board.total_players, 0);
    assert.ok(board.computed_at);
  });
});

describe("viewLeaderboard core", () => {
  it("never computed + viewer on cooldown → empty, computed_at null", async () => {
    const w = testWorld();
    const limiter = createMemoryRateLimiter(RATE_LIMITS.leaderboardRefreshViewer);
    await limiter.hit("k", { now: w.clock.now });
    const r = await viewLeaderboard({ backend: w.db.snapshot, viewerLimiter: limiter, viewerKey: "k", nowMs: w.clock.now });
    assert.equal(r.refresh, "viewer_cooldown");
    assert.equal(r.computed_at, null);
    assert.deepEqual(r.entries, []);
  });
});
