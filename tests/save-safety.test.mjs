import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { withPreservedLocalSave, preserveLocalSave, assertNotSaveKey, SAVE_UNTOUCHED } from "../js/save-safety.mjs";

function memoryStorage(init = {}) {
  const map = new Map(Object.entries(init));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

describe("save safety", () => {
  it("keeps the guest hbh2 save across a sign-up action", async () => {
    const save = JSON.stringify({ v: 3, cash: 999, cars: [1, 2] });
    const storage = memoryStorage({ hbh2: save });
    const r = await withPreservedLocalSave(async () => ({ signedUp: true }), { storage });
    assert.equal(r.ok, true);
    assert.equal(r.message, SAVE_UNTOUCHED);
    assert.equal(storage.getItem("hbh2"), save);
  });

  it("flags a wipe as a violation", async () => {
    const storage = memoryStorage({ hbh2: "{\"cash\":1}" });
    const r = await withPreservedLocalSave(async () => {
      storage.removeItem("hbh2");
      return "oops";
    }, { storage });
    assert.equal(r.ok, false);
    assert.match(r.message, /Local save changed/);
  });

  it("refuses to target the save key", () => {
    assert.throws(() => assertNotSaveKey("hbh2"), /Refusing to touch hbh2/);
    assert.doesNotThrow(() => assertNotSaveKey("hbh.playAsGuest"));
  });

  it("preserveLocalSave is a no-op on the game save", () => {
    assert.equal(preserveLocalSave(), SAVE_UNTOUCHED);
  });
});
