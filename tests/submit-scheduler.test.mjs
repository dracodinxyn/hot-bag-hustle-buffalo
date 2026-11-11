import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createScoreScheduler, normalizeStats } from "../js/accounts-submit.mjs";

function makeClock() {
  let t = 1_000_000;
  const timers = [];
  return {
    now: () => t,
    advance(ms) {
      t += ms;
      const due = timers.filter((x) => !x.cleared && x.at <= t).sort((a, b) => a.at - b.at);
      for (const x of due) {
        x.cleared = true;
        x.fn();
      }
    },
    schedule(fn, ms) {
      const id = { fn, at: t + ms, cleared: false };
      timers.push(id);
      return id;
    },
    cancel(id) {
      if (id) id.cleared = true;
    },
    pending() {
      return timers.filter((x) => !x.cleared).length;
    },
  };
}

function setup(overrides = {}) {
  const clock = makeClock();
  let signedIn = overrides.signedIn ?? true;
  const calls = [];
  const results = overrides.results || [{ ok: true, status: 200, data: { ok: true } }];
  const scheduler = createScoreScheduler({
    now: clock.now,
    schedule: clock.schedule,
    cancel: clock.cancel,
    isSignedIn: () => signedIn,
    isVisible: () => true,
    getPayload: overrides.getPayload || (() => ({
      stats: { total_wealth: 250, total_cash_earned: 100, miles_driven: 2, drivers_count: 1, cars_count: 1, current_rate: 8, missions_completed: 0 },
      play_time_seconds: 180,
      display_name: "Bagel Boss",
    })),
    async submitStats(stats, extra) {
      const next = results[Math.min(calls.length, results.length - 1)];
      calls.push({ stats, extra, at: clock.now() });
      if (typeof next === "function") return next(calls.length);
      return next;
    },
    config: { submitIntervalMs: 60_000, initialBackoffMs: 2_000, maxBackoffMs: 30_000, growthRetryMs: 5 * 60_000 },
    onResult: overrides.onResult,
  });
  return { clock, scheduler, calls, setSignedIn: (v) => { signedIn = v; } };
}

describe("normalizeStats", () => {
  it("drops junk and keeps the seven allowlisted fields", () => {
    const s = normalizeStats({ total_wealth: "12", drivers_count: 2.9, nope: 1, miles_driven: -4 });
    assert.equal(s.total_wealth, 12);
    assert.equal(s.drivers_count, 2);
    assert.equal(s.miles_driven, 0);
    assert.equal("nope" in s, false);
  });
});

describe("score scheduler", () => {
  it("does not submit until started, then every 60s", async () => {
    const { clock, scheduler, calls } = setup();
    scheduler.start();
    assert.equal(calls.length, 0);
    clock.advance(59_000);
    assert.equal(calls.length, 0);
    clock.advance(1_000);
    await Promise.resolve();
    assert.equal(calls.length, 1);
    clock.advance(60_000);
    await Promise.resolve();
    assert.equal(calls.length, 2);
  });

  it("submits on visibility hidden", async () => {
    const { scheduler, calls } = setup();
    scheduler.start();
    await scheduler.onVisibilityChange(true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].extra.play_time_seconds, 180);
  });

  it("submitNow uploads guest progress after sign-in (first-auth)", async () => {
    const { scheduler, calls } = setup();
    scheduler.onSignedIn();
    const r = await scheduler.submitNow("first-auth");
    assert.equal(r.ok, true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].stats.total_wealth, 250);
  });

  it("backs off on RATE_LIMITED and does not spam", async () => {
    const { clock, scheduler, calls } = setup({
      results: [{ ok: false, status: 429, data: { code: "RATE_LIMITED", retry_after_seconds: 10 } }],
    });
    scheduler.start();
    await scheduler.submitNow("manual");
    assert.equal(calls.length, 1);
    clock.advance(5_000);
    await Promise.resolve();
    assert.equal(calls.length, 1);
    clock.advance(5_000);
    await Promise.resolve();
    assert.equal(calls.length, 2);
  });

  it("stops until signed in again after NOT_SIGNED_IN", async () => {
    const { clock, scheduler, calls, setSignedIn } = setup({
      results: [{ ok: false, status: 401, data: { code: "NOT_SIGNED_IN" } }],
    });
    scheduler.start();
    await scheduler.submitNow("manual");
    assert.equal(calls.length, 1);
    clock.advance(60_000);
    await Promise.resolve();
    assert.equal(calls.length, 1);
    setSignedIn(true);
    scheduler.onSignedIn();
    await scheduler.submitNow("reauth");
    assert.equal(calls.length, 2);
  });

  it("waits after GROWTH_TOO_FAST instead of retrying immediately", async () => {
    const { clock, scheduler, calls } = setup({
      results: [{ ok: false, status: 422, data: { code: "GROWTH_TOO_FAST" } }],
    });
    await scheduler.submitNow("manual");
    scheduler.start();
    clock.advance(60_000);
    await Promise.resolve();
    assert.equal(calls.length, 1);
    clock.advance(5 * 60_000);
    await Promise.resolve();
    assert.equal(calls.length, 2);
  });

  it("does not resubmit an identical UNKNOWN_FIELD payload", async () => {
    const { clock, scheduler, calls } = setup({
      results: [{ ok: false, status: 400, data: { code: "UNKNOWN_FIELD", field: "fancy" } }],
    });
    await scheduler.submitNow("manual");
    scheduler.start();
    const skipped = await scheduler.onVisibilityChange(true);
    assert.equal(skipped.skipped, true);
    assert.equal(calls.length, 1);
    clock.advance(60_000);
    // interval may fire but skipIdentical still holds until force
    const status = scheduler.getStatus();
    assert.ok(status.lastError.skipRepeatIdentical);
  });

  it("does not submit when signed out", async () => {
    const { scheduler, calls } = setup({ signedIn: false });
    scheduler.start();
    const r = await scheduler.submitNow("manual");
    assert.equal(r.skipped, true);
    assert.equal(calls.length, 0);
  });

  it("exponential backoff on server errors is capped", async () => {
    const { clock, scheduler, calls } = setup({
      results: [{ ok: false, status: 500, data: { code: "SERVER_ERROR" } }],
    });
    scheduler.start();
    await scheduler.submitNow("manual");
    assert.equal(scheduler.getStatus().backoffMs, 2_000);
    clock.advance(2_000);
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
    assert.ok(calls.length >= 2);
    assert.equal(scheduler.getStatus().backoffMs, 4_000);
  });
});
