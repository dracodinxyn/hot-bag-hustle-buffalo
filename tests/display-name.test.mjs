import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { validateDisplayName, isBlockedName, NAME_ERRORS, DISPLAY_NAME_MAX } from "../js/display-name.mjs";

describe("validateDisplayName", () => {
  it("accepts a normal 716 name", () => {
    const r = validateDisplayName("  Bagel Boss  ");
    assert.equal(r.ok, true);
    assert.equal(r.name, "Bagel Boss");
  });

  it("allows hyphens and apostrophes", () => {
    assert.equal(validateDisplayName("O'Connor").ok, true);
    assert.equal(validateDisplayName("Skyway-Sal").ok, true);
  });

  it("rejects empty, short, and long names with comedy copy", () => {
    assert.equal(validateDisplayName("  ").message, NAME_ERRORS.required);
    assert.equal(validateDisplayName("Al").message, NAME_ERRORS.tooShort);
    assert.equal(validateDisplayName("x".repeat(DISPLAY_NAME_MAX + 1)).message, NAME_ERRORS.tooLong);
  });

  it("rejects funky characters", () => {
    const r = validateDisplayName("Boss <script>");
    assert.equal(r.ok, false);
    assert.equal(r.message, NAME_ERRORS.chars);
  });

  it("applies a light whole-word profanity filter", () => {
    assert.equal(isBlockedName("nice guy"), false);
    assert.equal(validateDisplayName("assclass").ok, true); // substring is fine
    const r = validateDisplayName("dumb shit");
    assert.equal(r.ok, false);
    assert.equal(r.message, NAME_ERRORS.profanity);
    assert.equal(validateDisplayName("Fuuu").ok, true);
  });
});
