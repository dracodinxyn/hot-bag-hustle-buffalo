import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CAPTCHA_MESSAGES,
  CAPTCHA_UNAVAILABLE,
  captchaEnabled,
  captchaGate,
  interpretSiteverify,
} from "../src/lib/captcha.ts";

describe("interpretSiteverify", () => {
  it("maps Cloudflare answers to ok/bad/missing/down", () => {
    assert.equal(interpretSiteverify(200, { success: true }), "ok");
    assert.equal(interpretSiteverify(200, { success: false, "error-codes": ["invalid-input-response"] }), "bad");
    assert.equal(interpretSiteverify(200, { success: false, "error-codes": ["timeout-or-duplicate"] }), "bad");
    assert.equal(interpretSiteverify(200, { success: false, "error-codes": ["missing-input-response"] }), "missing");
    assert.equal(interpretSiteverify(200, { success: false, "error-codes": ["invalid-input-secret"] }), "down");
    assert.equal(interpretSiteverify(500, { success: false }), "down");
    assert.equal(interpretSiteverify(200, null), "down");
  });
});

describe("captchaEnabled / captchaGate", () => {
  it("is off unless both secret and site key are set", () => {
    assert.equal(captchaEnabled(() => undefined), false);
    assert.equal(captchaEnabled((k) => (k === "TURNSTILE_SECRET" ? "s" : undefined)), false);
    assert.equal(captchaEnabled((k) => (k === "TURNSTILE_SECRET" ? "s" : k === "TURNSTILE_SITE_KEY" ? "site" : undefined)), true);
  });

  it("allows everything when the feature is off", async () => {
    const verdict = await captchaGate("", { enabled: false });
    assert.deepEqual(verdict, { allow: true, tight: false, why: "off" });
  });

  it("refuses a missing or junk token when on, but does not lock people out if Cloudflare is down or the widget is unavailable", async () => {
    const missing = await captchaGate("", { enabled: true, verify: async () => "ok" });
    assert.equal(missing.allow, false);
    if (!missing.allow) assert.equal(missing.message, CAPTCHA_MESSAGES.missing);

    const bad = await captchaGate("token", { enabled: true, verify: async () => "bad" });
    assert.equal(bad.allow, false);

    const down = await captchaGate("token", { enabled: true, verify: async () => "down" });
    assert.deepEqual(down, { allow: true, tight: true, why: "down" });

    const unavailable = await captchaGate(CAPTCHA_UNAVAILABLE, { enabled: true, verify: async () => "ok" });
    assert.deepEqual(unavailable, { allow: true, tight: true, why: "unavailable" });

    const ok = await captchaGate("token", { enabled: true, verify: async () => "ok" });
    assert.deepEqual(ok, { allow: true, tight: false, why: "ok" });
  });
});
