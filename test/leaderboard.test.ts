import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  STAT_BOUNDS,
  compareRows,
  findRank,
  mergeStats,
  rankRows,
  resolveLimit,
  resolveSort,
  sanitizeDisplayName,
  sanitizeStats,
  ZERO_STATS,
  type PlayerStats,
} from "../src/lib/bounds.ts";
import { createMemoryLeaderboardStore } from "../src/lib/memory-store.ts";
import { createPgliteSql, insertUser } from "./helpers.ts";
import { createSqlLeaderboardStore } from "../src/lib/store.ts";

const sample: PlayerStats = {
  total_wealth: 12_000,
  total_cash_earned: 20_000,
  miles_driven: 340.5,
  drivers_count: 3,
  cars_count: 4,
  current_rate: 85,
  missions_completed: 12,
};

describe("sanitizeStats", () => {
  it("accepts a complete in-bounds payload", () => {
    const result = sanitizeStats(sample);
    assert.equal(result.ok, true);
    if (result.ok) assert.deepEqual(result.stats, sample);
  });

  it("allows partial payloads", () => {
    const result = sanitizeStats({ total_wealth: 10 });
    assert.equal(result.ok, true);
    if (result.ok) assert.deepEqual(result.stats, { total_wealth: 10 });
  });

  it("rejects non-objects", () => {
    assert.equal(sanitizeStats(null).ok, false);
    assert.equal(sanitizeStats([]).ok, false);
    assert.equal(sanitizeStats("nope").ok, false);
  });

  it("rejects unknown keys (fail closed)", () => {
    const result = sanitizeStats({ total_wealth: 1, hacked: 99 });
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.error, /unknown stat field/);
      assert.equal(result.field, "hacked");
    }
  });

  it("rejects non-finite numbers and does not coerce strings", () => {
    assert.equal(sanitizeStats({ total_wealth: Infinity }).ok, false);
    assert.equal(sanitizeStats({ total_wealth: NaN }).ok, false);
    assert.equal(sanitizeStats({ total_wealth: "100" }).ok, false);
  });

  it("rejects negatives and values over the cap", () => {
    assert.equal(sanitizeStats({ total_wealth: -1 }).ok, false);
    assert.equal(sanitizeStats({ total_wealth: STAT_BOUNDS.total_wealth.max + 1 }).ok, false);
    assert.equal(sanitizeStats({ drivers_count: 10_001 }).ok, false);
    assert.equal(sanitizeStats({ miles_driven: STAT_BOUNDS.miles_driven.max + 1 }).ok, false);
  });

  it("rejects non-integer counts", () => {
    const result = sanitizeStats({ drivers_count: 1.5 });
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.field, "drivers_count");
  });

  it("accepts integer counts and float money/miles/rate", () => {
    const result = sanitizeStats({ cars_count: 2, miles_driven: 0.25, current_rate: 1.5, total_wealth: 0 });
    assert.equal(result.ok, true);
  });
});

describe("sanitizeDisplayName", () => {
  it("trims, strips control chars, and caps length", () => {
    assert.equal(sanitizeDisplayName("  Bagel  Boss  ", "x"), "Bagel Boss");
    assert.equal(sanitizeDisplayName("A".repeat(40), "x").length, 32);
    assert.equal(sanitizeDisplayName("", "Fallback"), "Fallback");
    assert.equal(sanitizeDisplayName(null, ""), "Driver");
  });
});

describe("mergeStats", () => {
  it("fills zeros for a new player", () => {
    assert.deepEqual(mergeStats(null, { total_wealth: 50 }), { ...ZERO_STATS, total_wealth: 50 });
  });

  it("keeps the max of lifetime columns so a worse save cannot rewind them", () => {
    const existing = { ...sample, total_cash_earned: 100, miles_driven: 10, missions_completed: 5 };
    const merged = mergeStats(existing, { total_cash_earned: 40, miles_driven: 3, missions_completed: 1, total_wealth: 7 });
    assert.equal(merged.total_cash_earned, 100);
    assert.equal(merged.miles_driven, 10);
    assert.equal(merged.missions_completed, 5);
    assert.equal(merged.total_wealth, 7);
  });

  it("lets snapshot stats move down (wealth, fleet, current rate)", () => {
    const merged = mergeStats(sample, { total_wealth: 1, drivers_count: 0, cars_count: 1, current_rate: 0 });
    assert.equal(merged.total_wealth, 1);
    assert.equal(merged.drivers_count, 0);
    assert.equal(merged.cars_count, 1);
    assert.equal(merged.current_rate, 0);
    assert.equal(merged.total_cash_earned, sample.total_cash_earned);
  });
});

describe("resolveSort / resolveLimit", () => {
  it("allowlists sort columns and defaults to total_wealth", () => {
    assert.equal(resolveSort("miles_driven"), "miles_driven");
    assert.equal(resolveSort("total_wealth; drop table user"), "total_wealth");
    assert.equal(resolveSort("user_id"), "total_wealth");
    assert.equal(resolveSort(undefined), "total_wealth");
  });

  it("clamps limit to 1..100", () => {
    assert.equal(resolveLimit(50), 50);
    assert.equal(resolveLimit(0), 1);
    assert.equal(resolveLimit(999), 100);
    assert.equal(resolveLimit("10"), 10);
    assert.equal(resolveLimit("nope"), 50);
  });
});

describe("rankRows", () => {
  const t = (id: string, wealth: number, at: string) => ({
    user_id: id,
    total_wealth: wealth,
    total_cash_earned: 0,
    miles_driven: 0,
    drivers_count: 0,
    cars_count: 0,
    current_rate: 0,
    missions_completed: 0,
    updated_at: at,
  });

  it("ranks higher scores first and assigns 1-based ranks", () => {
    const ranked = rankRows([t("a", 10, "2026-01-01T00:00:00Z"), t("b", 50, "2026-01-02T00:00:00Z")], "total_wealth");
    assert.deepEqual(ranked.map((r) => [r.user_id, r.rank]), [["b", 1], ["a", 2]]);
  });

  it("breaks ties by earlier updated_at, then user_id", () => {
    const ranked = rankRows(
      [t("b", 10, "2026-01-02T00:00:00Z"), t("a", 10, "2026-01-02T00:00:00Z"), t("c", 10, "2026-01-01T00:00:00Z")],
      "total_wealth",
    );
    assert.deepEqual(ranked.map((r) => r.user_id), ["c", "a", "b"]);
    assert.ok(compareRows(t("c", 10, "2026-01-01T00:00:00Z"), t("a", 10, "2026-01-02T00:00:00Z"), "total_wealth") < 0);
  });

  it("finds a user's rank even when they are not in the top N", () => {
    const rows = [t("a", 3, "2026-01-01T00:00:00Z"), t("b", 2, "2026-01-01T00:00:00Z"), t("c", 1, "2026-01-01T00:00:00Z")];
    assert.equal(findRank(rows, "c", "total_wealth"), 3);
    assert.equal(findRank(rows, "missing", "total_wealth"), null);
  });
});

describe("memory store upsert + list", () => {
  it("inserts, updates, and does not clobber other users", async () => {
    const store = createMemoryLeaderboardStore();
    const a = await store.upsert({ userId: "u1", displayName: "Ada", stats: { total_wealth: 100, miles_driven: 5 } });
    const b = await store.upsert({ userId: "u2", displayName: "Bev", stats: { total_wealth: 250 } });
    assert.equal(a.ok, true);
    assert.equal(b.ok, true);

    const again = await store.upsert({ userId: "u1", displayName: "Ada", stats: { total_wealth: 80, miles_driven: 9 } });
    assert.equal(again.ok, true);
    if (again.ok) {
      assert.equal(again.entry.total_wealth, 80);
      assert.equal(again.entry.miles_driven, 9);
    }

    const board = await store.list({ sort: "total_wealth", limit: 10, userId: "u1" });
    assert.equal(board.total_players, 2);
    assert.equal(board.entries[0]?.user_id, "u2");
    assert.equal(board.entries[0]?.rank, 1);
    assert.equal(board.me?.user_id, "u1");
    assert.equal(board.me?.rank, 2);
  });

  it("rejects out-of-bounds upserts and leaves the row unchanged", async () => {
    const store = createMemoryLeaderboardStore();
    await store.upsert({ userId: "u1", displayName: "Ada", stats: { total_wealth: 10 } });
    const bad = await store.upsert({ userId: "u1", displayName: "Ada", stats: { total_wealth: -4 } });
    assert.equal(bad.ok, false);
    const row = await store.getByUserId("u1");
    assert.equal(row?.total_wealth, 10);
  });

  it("sorts by any allowlisted column and still returns me when outside the page", async () => {
    const store = createMemoryLeaderboardStore();
    await store.upsert({ userId: "u1", displayName: "A", stats: { miles_driven: 1, cars_count: 9 } });
    await store.upsert({ userId: "u2", displayName: "B", stats: { miles_driven: 50, cars_count: 1 } });
    await store.upsert({ userId: "u3", displayName: "C", stats: { miles_driven: 20, cars_count: 5 } });

    const miles = await store.list({ sort: "miles_driven", limit: 1, userId: "u1" });
    assert.equal(miles.entries.length, 1);
    assert.equal(miles.entries[0]?.user_id, "u2");
    assert.equal(miles.me?.user_id, "u1");
    assert.equal(miles.me?.rank, 3);

    const cars = await store.list({ sort: "cars_count", limit: 10 });
    assert.deepEqual(cars.entries.map((e) => e.user_id), ["u1", "u3", "u2"]);
  });

  it("returns an empty board cleanly", async () => {
    const store = createMemoryLeaderboardStore();
    const board = await store.list({ sort: "total_wealth", limit: 50, userId: "nobody" });
    assert.deepEqual(board.entries, []);
    assert.equal(board.total_players, 0);
    assert.equal(board.me, null);
  });
});

describe("sql store on pglite", () => {
  it("applies migrations, upserts, ranks, and enforces lifetime max", async () => {
    const { sql, close } = await createPgliteSql();
    try {
      await insertUser(sql, "u1", "Ada");
      await insertUser(sql, "u2", "Bev");
      const store = createSqlLeaderboardStore(sql);

      const first = await store.upsert({
        userId: "u1",
        displayName: "Ada",
        stats: { total_wealth: 40, total_cash_earned: 100, miles_driven: 3, missions_completed: 2 },
      });
      assert.equal(first.ok, true);

      await store.upsert({
        userId: "u2",
        displayName: "Bev",
        stats: { total_wealth: 90, total_cash_earned: 90 },
      });

      const rewind = await store.upsert({
        userId: "u1",
        displayName: "Ada",
        stats: { total_wealth: 10, total_cash_earned: 20, miles_driven: 1, missions_completed: 1 },
      });
      assert.equal(rewind.ok, true);
      if (rewind.ok) {
        assert.equal(rewind.entry.total_wealth, 10);
        assert.equal(rewind.entry.total_cash_earned, 100);
        assert.equal(rewind.entry.miles_driven, 3);
        assert.equal(rewind.entry.missions_completed, 2);
      }

      const board = await store.list({ sort: "total_wealth", limit: 10, userId: "u1" });
      assert.equal(board.total_players, 2);
      assert.equal(board.entries[0]?.user_id, "u2");
      assert.equal(board.entries[0]?.rank, 1);
      assert.equal(board.me?.user_id, "u1");
      assert.equal(board.me?.rank, 2);
      assert.equal(board.entries[0]?.display_name, "Bev");
      // Public shape must not grow an email field.
      assert.equal("email" in (board.entries[0] ?? {}), false);
    } finally {
      await close();
    }
  });

  it("rejects unknown columns before touching the row", async () => {
    const { sql, close } = await createPgliteSql();
    try {
      await insertUser(sql, "u1", "Ada");
      const store = createSqlLeaderboardStore(sql);
      const result = await store.upsert({ userId: "u1", displayName: "Ada", stats: { not_a_stat: 1 } });
      assert.equal(result.ok, false);
      const row = await store.getByUserId("u1");
      assert.equal(row, null);
    } finally {
      await close();
    }
  });
});
