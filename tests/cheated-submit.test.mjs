import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { reduceAccounts, defaultAccountsState } from "../js/accounts-state.mjs";
import { boardMeNote, visibleRows } from "../js/accounts-board.mjs";
import { CHEATED_EXCLUSION_NOTE, createScoreScheduler, saveReportsCheated } from "../js/accounts-submit.mjs";
import { buildScoreBody } from "../js/hbh-auth.js";

describe("saveReportsCheated", () => {
  it("reads S.cheated (dev-cheats.mjs is not in this tree)", () => {
    assert.equal(saveReportsCheated({ cheated: true }), true);
    assert.equal(saveReportsCheated({ cheated: false }), false);
    assert.equal(saveReportsCheated({}), false);
    assert.equal(saveReportsCheated(null), false);
    assert.equal(saveReportsCheated(undefined), false);
  });

  it("also treats leaderboardEligible === false as cheated", () => {
    assert.equal(saveReportsCheated({ cheated: false }, { leaderboardEligible: false }), true);
    assert.equal(saveReportsCheated({}, { leaderboardEligible: true }), false);
    assert.equal(saveReportsCheated({}, { cheated: true }), true);
  });
});

describe("score scheduler sends cheated: true", () => {
  it("includes cheated: true in extra when the save is flagged, and omits it for an honest save", async () => {
    const calls = [];
    const scheduler = createScoreScheduler({
      isSignedIn: () => true,
      getPayload: () => ({
        stats: { total_wealth: 250, total_cash_earned: 100, miles_driven: 2, drivers_count: 1, cars_count: 1, current_rate: 8, missions_completed: 0 },
        play_time_seconds: 180,
        display_name: "Bagel Boss",
        save: { cheated: true },
        cheated: true,
      }),
      async submitStats(stats, extra) {
        calls.push({ stats, extra });
        return { ok: true, status: 200, data: { ok: true } };
      },
    });
    const sent = await scheduler.submitNow("manual");
    assert.equal(sent.ok, true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].extra.cheated, true);
    assert.equal(calls[0].extra.play_time_seconds, 180);
    assert.equal("cheated" in calls[0].stats, false, "cheated is not a stat");
  });

  it("sends cheated: true when only leaderboardEligible is false", async () => {
    const calls = [];
    const scheduler = createScoreScheduler({
      isSignedIn: () => true,
      getPayload: () => ({
        stats: { total_wealth: 10, total_cash_earned: 10, miles_driven: 0, drivers_count: 0, cars_count: 1, current_rate: 1, missions_completed: 0 },
        play_time_seconds: 5,
        leaderboardEligible: false,
      }),
      async submitStats(stats, extra) {
        calls.push({ extra });
        return { ok: true, status: 200, data: { ok: true } };
      },
    });
    await scheduler.submitNow();
    assert.equal(calls[0].extra.cheated, true);
  });

  it("does not send cheated for an honest save", async () => {
    const calls = [];
    const scheduler = createScoreScheduler({
      isSignedIn: () => true,
      getPayload: () => ({
        stats: { total_wealth: 10, total_cash_earned: 10, miles_driven: 0, drivers_count: 0, cars_count: 1, current_rate: 1, missions_completed: 0 },
        play_time_seconds: 5,
        save: { cheated: false },
      }),
      async submitStats(stats, extra) {
        calls.push({ extra });
        return { ok: true, status: 200, data: { ok: true } };
      },
    });
    await scheduler.submitNow();
    assert.equal("cheated" in calls[0].extra, false);
  });
});

describe("leaderboard UI for a cheated viewer", () => {
  it("keeps the server comedy note and does not invent a You rank row", () => {
    assert.equal(CHEATED_EXCLUSION_NOTE, "You used cheats, so Deb took you off the board. Honest money only, hun.");
    const data = {
      sort: "total_wealth",
      total_players: 1,
      entries: [{ rank: 1, user_id: "a", display_name: "A", total_wealth: 9 }],
      me: null,
      me_note: CHEATED_EXCLUSION_NOTE,
    };
    assert.equal(boardMeNote(data), CHEATED_EXCLUSION_NOTE);
    const rows = visibleRows(data);
    assert.equal(rows.length, 1);
    assert.equal(rows.some((r) => r.isMe), false);

    const state = reduceAccounts(defaultAccountsState(), { type: "BOARD_READY", data });
    assert.equal(state.board.me, null);
    assert.equal(state.board.meNote, CHEATED_EXCLUSION_NOTE);
    assert.equal(boardMeNote(state.board), CHEATED_EXCLUSION_NOTE);
  });
});

describe("buildScoreBody", () => {
  const stats = { total_wealth: 1 };

  it("sends cheated: true only when asked, never cheated: false", () => {
    assert.deepEqual(buildScoreBody(stats, { play_time_seconds: 3, display_name: "Deb", cheated: true }), {
      stats,
      play_time_seconds: 3,
      display_name: "Deb",
      cheated: true,
    });
    const honest = buildScoreBody(stats, { play_time_seconds: 3, cheated: false });
    assert.equal("cheated" in honest, false);
    const omitted = buildScoreBody(stats, { play_time_seconds: 3 });
    assert.equal("cheated" in omitted, false);
  });
});
