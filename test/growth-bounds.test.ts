import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  GROWTH_RULES,
  PLAY_TIME_MAX_SECONDS,
  ZERO_STATS,
  checkGrowth,
  overlayStats,
  resolveSortParam,
  validatePlayTime,
  type PlayerStats,
} from "../src/lib/bounds.ts";

const T0 = 1_800_000_000_000;
const base: PlayerStats = {
  total_wealth: 5_000,
  total_cash_earned: 10_000,
  miles_driven: 100,
  drivers_count: 2,
  cars_count: 3,
  current_rate: 50,
  missions_completed: 10,
};
const prev = { stats: base, play_time_seconds: 600, acceptedAtMs: T0 };
const next = (patch: Partial<PlayerStats>, play = 660) => ({ stats: { ...base, ...patch }, play_time_seconds: play });

describe("resolveSortParam", () => {
  it("maps short aliases and full names, defaults to total_wealth", () => {
    assert.equal(resolveSortParam("wealth"), "total_wealth");
    assert.equal(resolveSortParam("drivers"), "drivers_count");
    assert.equal(resolveSortParam("cars"), "cars_count");
    assert.equal(resolveSortParam("miles"), "miles_driven");
    assert.equal(resolveSortParam("cash"), "total_cash_earned");
    assert.equal(resolveSortParam("RATE"), "current_rate");
    assert.equal(resolveSortParam("missions"), "missions_completed");
    assert.equal(resolveSortParam("miles_driven"), "miles_driven");
    assert.equal(resolveSortParam(undefined), "total_wealth");
    assert.equal(resolveSortParam("wealth; drop table leaderboard"), "total_wealth");
    assert.equal(resolveSortParam("__proto__"), "total_wealth");
  });
});

describe("validatePlayTime", () => {
  it("requires a finite, non-negative, capped number", () => {
    assert.equal(validatePlayTime(12.5).ok, true);
    assert.equal(validatePlayTime("12").ok, false);
    assert.equal(validatePlayTime(NaN).ok, false);
    assert.equal(validatePlayTime(-1).ok, false);
    assert.equal(validatePlayTime(PLAY_TIME_MAX_SECONDS + 1).ok, false);
  });
});

describe("overlayStats", () => {
  it("keeps previous values for omitted fields and does not max-merge", () => {
    assert.deepEqual(overlayStats(base, { miles_driven: 5 }), { ...base, miles_driven: 5 });
    assert.deepEqual(overlayStats(null, { cars_count: 1 }), { ...ZERO_STATS, cars_count: 1 });
  });
});

describe("checkGrowth", () => {
  it("accepts normal play (60s at $50/s)", () => {
    const r = checkGrowth(prev, next({ total_cash_earned: 13_000, total_wealth: 8_000, miles_driven: 102, missions_completed: 12 }), T0 + 60_000);
    assert.equal(r.ok, true);
    if (r.ok) assert.equal(r.creditedSeconds, 60);
  });

  it("rejects lifetime counters going backwards", () => {
    for (const field of ["total_cash_earned", "miles_driven", "missions_completed"] as const) {
      const r = checkGrowth(prev, next({ [field]: base[field] - 1 }), T0 + 60_000);
      assert.equal(r.ok, false);
      if (!r.ok) {
        assert.equal(r.code, "STAT_WENT_BACKWARDS");
        assert.equal(r.field, field);
      }
    }
    const play = checkGrowth(prev, next({}, 599), T0 + 60_000);
    assert.equal(!play.ok && play.code, "STAT_WENT_BACKWARDS");
  });

  it("allows snapshot stats (wealth, fleet, rate) to drop — spending and bills are gameplay", () => {
    const r = checkGrowth(prev, next({ total_wealth: 100, drivers_count: 0, cars_count: 1, current_rate: 5 }), T0 + 60_000);
    assert.equal(r.ok, true);
  });

  it("rejects cash growth beyond rate × elapsed server time × headroom + bonus slack", () => {
    const elapsed = 60;
    const max = 50 * elapsed * GROWTH_RULES.rateHeadroom + GROWTH_RULES.bonusSlackFloor + GROWTH_RULES.bonusSlackPerSecond * elapsed;
    const okR = checkGrowth(prev, next({ total_cash_earned: base.total_cash_earned + max }), T0 + elapsed * 1000);
    assert.equal(okR.ok, true);
    const bad = checkGrowth(prev, next({ total_cash_earned: base.total_cash_earned + max + 1 }), T0 + elapsed * 1000);
    assert.equal(!bad.ok && bad.code, "GROWTH_TOO_FAST");
    assert.equal(!bad.ok && bad.field, "total_cash_earned");
  });

  it("measures elapsed with the server clock, not client play time", () => {
    // Client claims an hour of play in 10 real seconds.
    const r = checkGrowth(prev, next({}, 600 + 3600), T0 + 10_000);
    assert.equal(!r.ok && r.code, "GROWTH_TOO_FAST");
    assert.equal(!r.ok && r.field, "play_time_seconds");
  });

  it("credits offline time but caps it", () => {
    const week = GROWTH_RULES.maxCreditedSeconds;
    const r = checkGrowth(prev, next({}), T0 + (week + 86_400) * 1000);
    assert.equal(r.ok && r.creditedSeconds, week);
  });

  it("rejects wealth gains beyond plausible earnings and wealth above lifetime earnings", () => {
    const fast = checkGrowth(prev, next({ total_wealth: 1e9, total_cash_earned: 1e9 }), T0 + 1_000);
    assert.equal(!fast.ok && fast.code, "GROWTH_TOO_FAST");
    const impossible = checkGrowth(prev, next({ total_wealth: 100_000 }), T0 + 3600_000);
    assert.equal(!impossible.ok && impossible.code, "IMPOSSIBLE_STATS");
    assert.equal(!impossible.ok && impossible.field, "total_wealth");
  });

  it("caps current rate per vehicle and fleet growth per second", () => {
    const rate = checkGrowth(prev, next({ current_rate: GROWTH_RULES.maxRatePerVehicle * 5 + 1 }), T0 + 60_000);
    assert.equal(!rate.ok && rate.code, "IMPOSSIBLE_STATS");
    const fleet = checkGrowth(prev, next({ drivers_count: 500 }), T0 + 10_000);
    assert.equal(!fleet.ok && fleet.code, "GROWTH_TOO_FAST");
  });

  it("caps miles and missions by fleet × time", () => {
    const miles = checkGrowth(prev, next({ miles_driven: 100 + 5_000 }), T0 + 60_000);
    assert.equal(!miles.ok && miles.field, "miles_driven");
    const missions = checkGrowth(prev, next({ missions_completed: 10 + 1_000 }), T0 + 60_000);
    assert.equal(!missions.ok && missions.field, "missions_completed");
  });

  it("first submit (no server baseline) is bounded by client play time, capped", () => {
    const fresh = { stats: { ...ZERO_STATS, total_cash_earned: 900, total_wealth: 500, cars_count: 1, current_rate: 5 }, play_time_seconds: 0 };
    assert.equal(checkGrowth(null, fresh, T0).ok, true); // within flat slack
    const cheat = { stats: { ...ZERO_STATS, total_cash_earned: 1e12, total_wealth: 1e12, cars_count: 1, current_rate: 5 }, play_time_seconds: 60 };
    assert.equal(checkGrowth(null, cheat, T0).ok, false);
  });
});
