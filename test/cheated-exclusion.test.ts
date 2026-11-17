import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ERRORS } from "../src/lib/errors.ts";
import { createLeaderboardHandler, createScoresHandler } from "../src/lib/handlers.ts";
import { CHEATED_EXCLUSION_NOTE, SNAPSHOT_TTL_MS, createSqlSnapshotBackend, viewLeaderboard } from "../src/lib/lazy-leaderboard.ts";
import { RATE_LIMITS, createSqlRateLimiter } from "../src/lib/rate-limit.ts";
import { createSqlScoreRepo, submitScore } from "../src/lib/scores.ts";
import { MIN, fakeReq, fakeRes, testWorld, type TestWorld } from "./game-helpers.ts";
import { createPgliteSql, insertUser } from "./helpers.ts";

const good = { total_wealth: 400, total_cash_earned: 800, miles_driven: 3, drivers_count: 1, cars_count: 1, current_rate: 5, missions_completed: 2 };
const T0 = Date.UTC(2026, 10, 10, 6, 0, 0);

async function post(w: TestWorld, body: unknown, opts: { user?: string | null; ip?: string } = {}) {
  const res = fakeRes();
  await createScoresHandler(w.deps)(
    fakeReq({ method: "POST", url: "/api/scores", body, user: opts.user === undefined ? "u1" : opts.user, headers: { "x-forwarded-for": opts.ip ?? "10.0.0.1" } }),
    res,
  );
  return res;
}

async function view(w: TestWorld, opts: { user?: string | null; ip?: string; query?: string } = {}) {
  const res = fakeRes();
  await createLeaderboardHandler(w.deps)(
    fakeReq({ url: `/api/leaderboard${opts.query ?? ""}`, user: opts.user ?? null, headers: { "x-forwarded-for": opts.ip ?? "10.0.0.9" } }),
    res,
  );
  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  return res.body;
}

describe("POST /api/scores: cheated flag", () => {
  it("stores cheated: true on the player row", async () => {
    const w = testWorld();
    const res = await post(w, { stats: good, play_time_seconds: 60, cheated: true });
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    assert.equal(res.body.entry.cheated, true);
    assert.equal(w.db.live.get("u1")!.cheated, true);
  });

  it("is sticky: later submits with false or omitted cannot clear it, and neither can a reset", async () => {
    const w = testWorld();
    assert.equal((await post(w, { stats: good, play_time_seconds: 60, cheated: true })).statusCode, 200);

    w.advance(MIN);
    const cleared = await post(w, { stats: good, play_time_seconds: 120, cheated: false });
    assert.equal(cleared.statusCode, 200, JSON.stringify(cleared.body));
    assert.equal(cleared.body.entry.cheated, true);
    assert.equal(w.db.live.get("u1")!.cheated, true);

    w.advance(MIN);
    const omitted = await post(w, { stats: good, play_time_seconds: 180 });
    assert.equal(omitted.statusCode, 200);
    assert.equal(w.db.live.get("u1")!.cheated, true);

    w.advance(MIN);
    const reset = await post(w, { reset: true, cheated: false });
    assert.equal(reset.statusCode, 200);
    assert.equal(reset.body.reset, true);
    assert.equal(reset.body.entry.cheated, true);
    assert.equal(w.db.live.get("u1")!.total_cash_earned, 0);
    assert.equal(w.db.live.get("u1")!.cheated, true);
  });

  it("omitted or false on a clean player leaves the flag false", async () => {
    const w = testWorld();
    assert.equal((await post(w, { stats: good, play_time_seconds: 60 })).statusCode, 200);
    assert.equal(w.db.live.get("u1")!.cheated, false);
    w.advance(MIN);
    assert.equal((await post(w, { stats: good, play_time_seconds: 120, cheated: false })).statusCode, 200);
    assert.equal(w.db.live.get("u1")!.cheated, false);
  });

  it("rejects a non-boolean cheated value and writes nothing", async () => {
    const cases: unknown[] = [1, "true", "false", null, { yes: true }, [true]];
    for (const cheated of cases) {
      const w = testWorld();
      const res = await post(w, { stats: good, play_time_seconds: 60, cheated });
      assert.equal(res.statusCode, 400, JSON.stringify({ cheated, body: res.body }));
      assert.equal(res.body.code, "CHEATED_NOT_BOOLEAN");
      assert.equal(res.body.field, "cheated");
      assert.equal(res.body.message, ERRORS.CHEATED_NOT_BOOLEAN.message);
      assert.equal(w.db.live.size, 0);
    }
  });

  it("keeps UNKNOWN_FIELD when cheated is smuggled inside stats", async () => {
    const w = testWorld();
    const res = await post(w, { stats: { ...good, cheated: true }, play_time_seconds: 60 });
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.code, "UNKNOWN_FIELD");
    assert.equal(res.body.field, "cheated");
    assert.equal(w.db.live.size, 0);
  });
});

describe("lazy snapshot excludes cheated players", () => {
  it("drops cheated rows from ranks and shows the comedy note to the cheater", async () => {
    const w = testWorld();
    assert.equal((await post(w, { stats: { ...good, total_wealth: 100, total_cash_earned: 200 }, play_time_seconds: 30 }, { user: "honest-low" })).statusCode, 200);
    assert.equal((await post(w, { stats: { ...good, total_wealth: 900, total_cash_earned: 1000 }, play_time_seconds: 30, cheated: true }, { user: "cheater" })).statusCode, 200);
    assert.equal((await post(w, { stats: { ...good, total_wealth: 500, total_cash_earned: 600 }, play_time_seconds: 30 }, { user: "honest-high" })).statusCode, 200);

    const board = await view(w, { user: "cheater" });
    assert.equal(board.refresh, "refreshed");
    assert.equal(board.total_players, 2);
    assert.deepEqual(board.entries.map((e: { user_id: string }) => e.user_id), ["honest-high", "honest-low"]);
    assert.equal(board.entries[0].rank, 1);
    assert.equal(board.entries[1].rank, 2);
    assert.equal(board.entries.some((e: { user_id: string }) => e.user_id === "cheater"), false);
    assert.equal(board.me, null);
    assert.equal(board.me_note, CHEATED_EXCLUSION_NOTE);
    assert.equal(board.me_note, "You used cheats, so Deb took you off the board. Honest money only, hun.");

    const honest = await view(w, { user: "honest-low", ip: "10.0.0.10" });
    assert.equal(honest.refresh, "fresh");
    assert.equal(honest.me?.user_id, "honest-low");
    assert.equal(honest.me?.rank, 2);
    assert.equal(honest.me_note, null);

    const guest = await view(w, { user: null, ip: "10.0.0.11" });
    assert.equal(guest.me, null);
    assert.equal(guest.me_note, null);
  });
});

describe("cheated exclusion on PGlite (real SQL + migration 0005)", () => {
  it("persists the sticky flag, excludes the player from the snapshot, and rejects a bad type", async () => {
    const { sql, close } = await createPgliteSql();
    try {
      const cols = await sql.query<{ column_name: string }>(
        "select column_name from information_schema.columns where table_name = 'leaderboard' and column_name = 'cheated'",
      );
      assert.equal(cols.length, 1, "0005_cheated.sql must be applied by the test helper");

      const repo = createSqlScoreRepo(sql);
      const backend = createSqlSnapshotBackend(sql);
      for (const id of ["a", "b", "c"]) await insertUser(sql, id, id.toUpperCase());

      const ok = async (userId: string, body: Record<string, unknown>, now: number) => {
        const r = await submitScore({ repo, userId, fallbackName: userId, body, nowMs: now });
        assert.equal(r.ok, true, JSON.stringify(r.body));
        return r;
      };

      await ok("a", { stats: { total_cash_earned: 900, total_wealth: 800, cars_count: 1, current_rate: 5 }, play_time_seconds: 30 }, T0);
      const tagged = await ok("b", { stats: { total_cash_earned: 5000, total_wealth: 4000, cars_count: 1, current_rate: 5 }, play_time_seconds: 30, cheated: true }, T0);
      assert.ok(tagged.ok && tagged.body.entry.cheated);

      // Sticky in SQL even if the client sends false.
      const again = await ok("b", { stats: { total_cash_earned: 5000, total_wealth: 4000, cars_count: 1, current_rate: 5 }, play_time_seconds: 40, cheated: false }, T0 + 60_000);
      assert.ok(again.ok && again.body.entry.cheated);
      const live = await sql.query<{ cheated: boolean }>("select cheated from leaderboard where user_id = $1", ["b"]);
      assert.equal(live[0]!.cheated, true);

      // SQL OR: a raw upsert that tries to write false still leaves true.
      await sql.query(
        `insert into leaderboard (user_id, display_name, cheated) values ($1,$2,false)
         on conflict (user_id) do update set cheated = leaderboard.cheated or excluded.cheated`,
        ["b", "B"],
      );
      const still = await sql.query<{ cheated: boolean }>("select cheated from leaderboard where user_id = $1", ["b"]);
      assert.equal(still[0]!.cheated, true);

      const bad = await submitScore({
        repo,
        userId: "c",
        fallbackName: "c",
        body: { stats: { total_cash_earned: 10, total_wealth: 5, cars_count: 1, current_rate: 1 }, play_time_seconds: 10, cheated: "yes" },
        nowMs: T0,
      });
      assert.equal(bad.ok, false);
      if (!bad.ok) {
        assert.equal(bad.body.code, "CHEATED_NOT_BOOLEAN");
        assert.equal(bad.status, 400);
      }
      assert.equal((await sql.query("select 1 from leaderboard where user_id = $1", ["c"])).length, 0);

      await ok("c", { stats: { total_cash_earned: 100, total_wealth: 50, cars_count: 1, current_rate: 2 }, play_time_seconds: 30 }, T0);

      const limiter = createSqlRateLimiter(sql, RATE_LIMITS.leaderboardRefreshViewer);
      const first = await viewLeaderboard({ backend, viewerLimiter: limiter, viewerKey: "user:b", userId: "b", nowMs: T0 + 1000 });
      assert.equal(first.refresh, "refreshed");
      assert.equal(first.total_players, 2);
      assert.deepEqual(first.entries.map((e) => e.user_id), ["a", "c"]);
      assert.equal(first.entries[0]!.rank, 1);
      assert.equal(first.me, null);
      assert.equal(first.me_note, CHEATED_EXCLUSION_NOTE);

      const honest = await viewLeaderboard({ backend, viewerLimiter: limiter, viewerKey: "user:a", userId: "a", nowMs: T0 + 2000 });
      assert.equal(honest.me?.user_id, "a");
      assert.equal(honest.me?.rank, 1);
      assert.equal(honest.me_note, null);

      // After TTL, the cheater is still absent (flag never lifted).
      const later = await viewLeaderboard({ backend, viewerLimiter: limiter, viewerKey: "ip:2", userId: "b", nowMs: T0 + 1000 + SNAPSHOT_TTL_MS });
      assert.equal(later.refresh, "refreshed");
      assert.equal(later.total_players, 2);
      assert.equal(later.entries.some((e) => e.user_id === "b"), false);
      assert.equal(later.me_note, CHEATED_EXCLUSION_NOTE);
    } finally {
      await close();
    }
  });
});
