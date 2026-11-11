import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mapAuthError, mapScoreError, FORGOT_PASSWORD_COPY, AUTH_MESSAGES, SCORE_MESSAGES } from "../js/accounts-errors.mjs";

describe("mapAuthError", () => {
  it("maps better-auth bad password to comedy copy", () => {
    const r = mapAuthError({ ok: false, status: 401, data: { code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid email or password" } });
    assert.equal(r.ok, false);
    assert.equal(r.code, "INVALID_EMAIL_OR_PASSWORD");
    assert.equal(r.message, AUTH_MESSAGES.INVALID_EMAIL_OR_PASSWORD);
  });

  it("maps already-exists", () => {
    const r = mapAuthError({ ok: false, status: 422, data: { code: "USER_ALREADY_EXISTS" } });
    assert.match(r.message, /already clocked in/i);
  });

  it("maps network failures", () => {
    const r = mapAuthError({ ok: false, status: 0, network: true });
    assert.equal(r.code, "NETWORK");
    assert.equal(r.message, AUTH_MESSAGES.NETWORK);
  });

  it("passes through ok", () => {
    assert.deepEqual(mapAuthError({ ok: true }), { ok: true, message: "" });
  });
});

describe("forgot password copy", () => {
  it("is honest about the missing email machine", () => {
    assert.match(FORGOT_PASSWORD_COPY, /coming soon/i);
    assert.match(FORGOT_PASSWORD_COPY, /Deb/i);
  });
});

describe("mapScoreError", () => {
  const codes = [
    ["NOT_SIGNED_IN", 401],
    ["GROWTH_TOO_FAST", 422],
    ["IMPOSSIBLE_STATS", 422],
    ["STAT_WENT_BACKWARDS", 409],
    ["NOT_A_NUMBER", 400],
    ["UNKNOWN_FIELD", 400],
    ["RATE_LIMITED", 429],
  ];

  for (const [code, status] of codes) {
    it(`handles ${code} without becoming a toast-spam`, () => {
      const r = mapScoreError({ ok: false, status, data: { ok: false, code, message: "server" } });
      assert.equal(r.ok, false);
      assert.equal(r.code, code);
      assert.equal(r.message, SCORE_MESSAGES[code]);
      assert.equal(r.toast, false);
      assert.equal(r.quiet, true);
    });
  }

  it("stops the scheduler until sign-in on NOT_SIGNED_IN", () => {
    const r = mapScoreError({ ok: false, status: 401, data: { code: "NOT_SIGNED_IN" } });
    assert.equal(r.stopUntilSignedIn, true);
  });

  it("backs off RATE_LIMITED using retry_after_seconds", () => {
    const r = mapScoreError({ ok: false, status: 429, data: { code: "RATE_LIMITED", retry_after_seconds: 17 } });
    assert.equal(r.backoff, true);
    assert.equal(r.retryAfterMs, 17_000);
  });

  it("waits minutes after GROWTH_TOO_FAST so a later submit can pass", () => {
    const r = mapScoreError({ ok: false, status: 422, data: { code: "GROWTH_TOO_FAST" } }, { growthRetryMs: 5 * 60_000 });
    assert.equal(r.retryAfterMs, 5 * 60_000);
    assert.equal(r.backoff, false);
  });

  it("marks bad payloads so the same body is not resent immediately", () => {
    const r = mapScoreError({ ok: false, status: 400, data: { code: "UNKNOWN_FIELD", field: "fancy" } });
    assert.equal(r.skipRepeatIdentical, true);
  });

  it("treats a 401 without a code as NOT_SIGNED_IN", () => {
    const r = mapScoreError({ ok: false, status: 401, data: {} });
    assert.equal(r.code, "NOT_SIGNED_IN");
    assert.equal(r.stopUntilSignedIn, true);
  });
});
