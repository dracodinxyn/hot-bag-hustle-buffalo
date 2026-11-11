import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MODELS, isCrateOnlyModel } from '../js/economy.mjs';
import { modelUnlocked, MODEL_UNLOCK_GRADE } from '../js/progression.mjs';
import { carMergeable } from '../js/flow.mjs';
import { PLAYER_KINDS } from '../js/car-sprites.mjs';
import { PACKS } from '../js/hot-tokens.mjs';
import { roadstarLine } from '../js/buffalo-flavor.mjs';

test('Teslo Roadstar is crate-only at model index 8 (existing indices unmoved)', () => {
  assert.equal(MODELS[7][0], 'Armored Wing Truck');
  assert.equal(MODELS[8][0], 'Teslo Roadstar');
  assert.equal(isCrateOnlyModel(8), true);
  assert.equal(isCrateOnlyModel(7), false);
  assert.equal(modelUnlocked({ shop: { grade: 4 } }, 8), false);
  assert.equal(PLAYER_KINDS[8], 'roadstar');
  assert.ok(PLAYER_KINDS.length === MODELS.length);
  // Two armored trucks must not merge into the Roadstar.
  const a = { id: 1, m: 7, stage: 0, status: 'ok' }, b = { id: 2, m: 7, stage: 0, status: 'ok' };
  assert.equal(carMergeable({ quests: {} }, a), false);
  // Crate table awards it.
  const armored = PACKS.armored || PACKS.find?.((p) => p.id === 'armored');
  const pack = armored.rewards || armored.table || armored;
  const blob = JSON.stringify(PACKS);
  assert.match(blob, /"car":8/);
  assert.doesNotMatch(MODELS[8][0], /Tesla/);
  assert.match(roadstarLine(1), /rocket|Roadstar|33 bus|Cheerios|Orchard Park/i);
});
