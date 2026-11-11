import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SNAPSHOT_TTL_MS, createSqlSnapshotBackend, viewLeaderboard } from "../src/lib/lazy-leaderboard.ts";
import { RATE_LIMITS, createSqlRateLimiter } from "../src/lib/rate-limit.ts";
import { createSqlScoreRepo, submitScore } from "../src/lib/scores.ts";
import { createPgliteSql, insertUser } from "./helpers.ts";

const T0 = Date.UTC(2026, 10, 10, 6, 0, 0);

describe("lazy leaderboard on PGlite (real SQL + migrations)", () => {
  it("submits write only live rows; a view after TTL rebuilds a ranked snapshot for every sort", async () => {
    const { sql, close } = await createPgliteSql();
    try {
      const repo = createSqlScoreRepo(sql);
      const backend = createSqlSnapshotBackend(sql);
      for (const id of ["a", "b", "c"]) await insertUser(sql, id, id.toUpperCase());

      const ok = async (userId: string, stats: Record<string, number>, play: number, now: number) => {
        const r = await submitScore({ repo, userId, fallbackName: userId, body: { stats, play_time_seconds: play }, nowMs: now });
        assert.equal(r.ok, true, JSON.stringify(r.body));
      };
      await ok("a", { total_cash_earned: 900, total_wealth: 800, cars_count: 1, current_rate: 5 }, 30, T0);
      await ok("b", { total_cash_earned: 500, total_wealth: 100, miles_driven: 8, cars_count: 2, current_rate: 9 }, 30, T0);

      // Nothing viewed yet → snapshot never computed.
      assert.equal((await backend.readMeta()).computedAtMs, null);
      const snapCount = async () => Number((await sql.query<{ n: number }>("select count(*)::int as n from leaderboard_snapshot"))[0]!.n);
      assert.equal(await snapCount(), 0);

      const limiter = createSqlRateLimiter(sql, RATE_LIMITS.leaderboardRefreshViewer);
      const first = await viewLeaderboard({ backend, viewerLimiter: limiter, viewerKey: "ip:1", nowMs: T0 + 1000 });
      assert.equal(first.refresh, "refreshed");
      assert.equal(first.total_players, 2);
      assert.equal(first.entries[0]!.user_id, "a");
      assert.equal(first.computed_at, new Date(T0 + 1000).toISOString());

      // Rewind is rejected by SQL repo too.
      const rewind = await submitScore({ repo, userId: "a", fallbackName: "a", body: { stats: { total_cash_earned: 1 }, play_time_seconds: 40 }, nowMs: T0 + 60_000 });
      assert.equal(rewind.ok, false);
      if (!rewind.ok) assert.equal(rewind.body.code, "STAT_WENT_BACKWARDS");

      await ok("c", { total_cash_earned: 300, total_wealth: 10, missions_completed: 4, drivers_count: 3, cars_count: 1, current_rate: 2 }, 30, T0 + 60_000);
      const during = await viewLeaderboard({ backend, viewerLimiter: limiter, viewerKey: "ip:2", nowMs: T0 + 2 * 60_000 });
      assert.equal(during.refresh, "fresh");
      assert.equal(during.total_players, 2, "frozen within TTL");

      const after = await viewLeaderboard({ backend, viewerLimiter: limiter, viewerKey: "ip:3", nowMs: T0 + 1000 + SNAPSHOT_TTL_MS });
      assert.equal(after.refresh, "refreshed");
      assert.equal(after.total_players, 3);

      const top = async (sort: string) =>
        (await viewLeaderboard({ backend, viewerLimiter: limiter, viewerKey: "ip:4", sort, nowMs: T0 + 1000 + SNAPSHOT_TTL_MS + 5 })).entries.map((e) => e.user_id);
      assert.deepEqual(await top("wealth"), ["a", "b", "c"]);
      assert.deepEqual(await top("miles"), ["b", "a", "c"]);
      assert.deepEqual(await top("rate"), ["b", "a", "c"]);
      assert.deepEqual(await top("drivers"), ["c", "a", "b"]);
      assert.deepEqual(await top("missions"), ["c", "a", "b"]);

      const me = await viewLeaderboard({ backend, viewerLimiter: limiter, viewerKey: "ip:4", sort: "cash", limit: 1, userId: "c", nowMs: T0 + SNAPSHOT_TTL_MS + 2000 });
      assert.equal(me.entries.length, 1);
      assert.equal(me.me?.rank, 3);
      assert.equal("email" in me.entries[0]!, false);
    } finally {
      await close();
    }
  });

  it("refresh claim is a single conditional UPDATE: concurrent claimers → exactly one winner; lock expires", async () => {
    const { sql, close } = await createPgliteSql();
    try {
      const backend = createSqlSnapshotBackend(sql);
      const claims = await Promise.all(Array.from({ length: 10 }, () => backend.tryClaimRefresh(T0, SNAPSHOT_TTL_MS, 30_000)));
      assert.equal(claims.filter(Boolean).length, 1);
      assert.equal(await backend.tryClaimRefresh(T0 + 29_999, SNAPSHOT_TTL_MS, 30_000), false);
      assert.equal(await backend.tryClaimRefresh(T0 + 30_000, SNAPSHOT_TTL_MS, 30_000), true, "stale lock reclaimable");
      await backend.rebuild(T0 + 30_000);
      const meta = await backend.readMeta();
      assert.equal(meta.computedAtMs, T0 + 30_000);
      assert.equal(meta.generation, 1);
      assert.equal(await backend.tryClaimRefresh(T0 + 30_001, SNAPSHOT_TTL_MS, 30_000), false, "fresh snapshot can't be claimed");
      assert.equal(await backend.tryClaimRefresh(T0 + 30_000 + SNAPSHOT_TTL_MS, SNAPSHOT_TTL_MS, 30_000), true);
    } finally {
      await close();
    }
  });

  it("concurrent views on SQL: one recompute, per-viewer limiter persists across instances", async () => {
    const { sql, close } = await createPgliteSql();
    try {
      const backend = createSqlSnapshotBackend(sql);
      let rebuilds = 0;
      const counting = { ...backend, rebuild: async (n: number) => { rebuilds++; return backend.rebuild(n); } };
      const views = await Promise.all(
        Array.from({ length: 8 }, (_, i) =>
          viewLeaderboard({ backend: counting, viewerLimiter: createSqlRateLimiter(sql, RATE_LIMITS.leaderboardRefreshViewer), viewerKey: `ip:${i}`, nowMs: T0 }),
        ),
      );
      assert.equal(rebuilds, 1);
      assert.equal(views.filter((v) => v.refresh === "refreshed").length, 1);

      // Same viewer key across two limiter instances (two serverless instances).
      const failing = { ...backend, rebuild: async () => { throw new Error("boom"); } };
      const r1 = await viewLeaderboard({ backend: failing, viewerLimiter: createSqlRateLimiter(sql, RATE_LIMITS.leaderboardRefreshViewer), viewerKey: "user:x", nowMs: T0 + SNAPSHOT_TTL_MS });
      assert.equal(r1.refresh, "failed");
      const r2 = await viewLeaderboard({ backend: failing, viewerLimiter: createSqlRateLimiter(sql, RATE_LIMITS.leaderboardRefreshViewer), viewerKey: "user:x", nowMs: T0 + SNAPSHOT_TTL_MS + 1 });
      assert.equal(r2.refresh, "viewer_cooldown");
      assert.equal(r2.stale, true);
      assert.equal(r2.computed_at, new Date(T0).toISOString(), "old snapshot still served");
    } finally {
      await close();
    }
  });
});
