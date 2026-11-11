import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatUpdatedAgo, visibleRows, formatStat, boardSubline, boardHeadline } from "../js/accounts-board.mjs";
import { shouldBypassServiceWorker, ACCOUNTS_SW_FILES } from "../js/sw-accounts-snippet.mjs";
import { shouldNudgeGuest, SIGNIN_NUDGE } from "../js/phone-nudge.mjs";

describe("leaderboard helpers", () => {
  it("formats the lazy snapshot time", () => {
    const now = Date.parse("2026-11-11T21:00:00.000Z");
    assert.equal(formatUpdatedAgo("2026-11-11T21:00:00.000Z", now), "Updated just now");
    assert.equal(formatUpdatedAgo("2026-11-11T20:57:00.000Z", now), "Updated 3 min ago");
    assert.equal(formatUpdatedAgo("2026-11-11T20:59:00.000Z", now), "Updated 1 min ago");
  });

  it("appends a You row when the player is off the top 100", () => {
    const rows = visibleRows({
      sort: "total_wealth",
      entries: [{ rank: 1, user_id: "a", display_name: "A", total_wealth: 9 }],
      me: { rank: 140, user_id: "me", display_name: "Bagel Boss", total_wealth: 2 },
    });
    assert.equal(rows.length, 2);
    assert.equal(rows[1].isMe, true);
    assert.equal(rows[1].offPage, true);
    assert.equal(rows[1].rank, 140);
    assert.match(rows[1].valueLabel, /\$2/);
  });

  it("marks you in-place when already on the page", () => {
    const rows = visibleRows({
      sort: "miles_driven",
      entries: [
        { rank: 1, user_id: "me", display_name: "Bagel Boss", miles_driven: 12.4 },
        { rank: 2, user_id: "x", display_name: "X", miles_driven: 3 },
      ],
      me: { rank: 1, user_id: "me", display_name: "Bagel Boss", miles_driven: 12.4 },
    });
    assert.equal(rows.length, 2);
    assert.equal(rows[0].isMe, true);
    assert.equal(rows[0].offPage, undefined);
    assert.equal(formatStat("miles_driven", 12.4), "12.4 mi");
  });

  it("has a comedy header and clipboard subline", () => {
    assert.ok(boardHeadline().length > 4);
    const line = boardSubline({ computedAt: "2026-11-11T20:57:00.000Z", totalPlayers: 2 }, Date.parse("2026-11-11T21:00:00.000Z"));
    assert.match(line, /Updated 3 min ago/);
    assert.match(line, /2 hustlers/);
  });
});

describe("service worker API bypass", () => {
  it("never claims /api/*", () => {
    assert.equal(shouldBypassServiceWorker("/api/session"), true);
    assert.equal(shouldBypassServiceWorker("https://game.example/api/leaderboard?sort=wealth"), true);
    assert.equal(shouldBypassServiceWorker("/api/auth/get-session"), true);
    assert.equal(shouldBypassServiceWorker("/api"), true);
    assert.equal(shouldBypassServiceWorker("/js/accounts-ui.mjs"), false);
    assert.equal(shouldBypassServiceWorker("/index.html"), false);
  });

  it("lists every new file that must be precached", () => {
    assert.ok(ACCOUNTS_SW_FILES.includes("./js/hbh-auth.js"));
    assert.ok(ACCOUNTS_SW_FILES.includes("./js/accounts-ui.mjs"));
    assert.ok(ACCOUNTS_SW_FILES.includes("./css/accounts.css"));
  });
});

describe("Mom / Deb sign-in nudge", () => {
  it("is the requested line and only fires for guests after the tutorial", () => {
    assert.equal(SIGNIN_NUDGE.text, "Sign in so the leaderboard knows it's you, hun.");
    assert.equal(SIGNIN_NUDGE.from, "mom");
    assert.equal(SIGNIN_NUDGE.action.kind, "signin");
    assert.equal(shouldNudgeGuest({ isGuest: true, tutorialFinished: true }), true);
    assert.equal(shouldNudgeGuest({ isGuest: true, tutorialFinished: false }), false);
    assert.equal(shouldNudgeGuest({ isGuest: false, tutorialFinished: true }), false);
  });
});
