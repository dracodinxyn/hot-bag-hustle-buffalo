import test from 'node:test';
import assert from 'node:assert/strict';
import { freshSave, migrateSave } from '../js/save.mjs';
import { carAssetValue } from '../js/progression.mjs';
import { tripGross } from '../js/economy.mjs';
import { isFreshSave, mergePairs } from '../js/flow.mjs';
import { ensurePhone, tutorialStep } from '../js/phone.mjs';

const NOW = Date.UTC(2026, 10, 10, 15);
// A 0.7.1-shaped save: no S.flow, S.phone, car.ms or car.basis, no carMerges stat.
const legacy = () => { const S = migrateSave(freshSave(NOW - 864e5), NOW - 864e5); delete S.flow; delete S.phone; S.st.del = 120; S.cash = 4321;
  S.cars = [{ id: 1, m: 1, stage: 0, p: { eng: 1, tir: 0, bod: 0, seat: 0 }, drv: 7, st: 'idle', status: 'ok', wear: 10, wp: [] }, { id: 2, m: 1, stage: 0, p: { eng: 0, tir: 0, bod: 0, seat: 0 }, drv: null, st: 'idle', status: 'ok', wear: 0, wp: [] }];
  return JSON.parse(JSON.stringify(S)); };

test('0.7.1 save loads unchanged: cash, cars, values and pay are the same', () => {
  const raw = legacy(); const S = migrateSave(raw, NOW); ensurePhone(S, { fresh: isFreshSave(S) });
  assert.equal(S.cash, 4321); assert.equal(S.cars.length, 2);
  assert.equal(isFreshSave(S), false, 'no starter car for existing players');
  assert.equal(tutorialStep(S), null, 'no tutorial for existing players');
  assert.equal(carAssetValue(S.cars[1]), carAssetValue({ ...S.cars[1], basis: undefined }));
  assert.equal(tripGross(S.cars[0], 1, 0), tripGross({ ...S.cars[0], ms: 0 }, 1, 0));
  assert.ok(S.cars.every((c) => Number.isFinite(carAssetValue(c))));
  assert.equal(mergePairs(S).length, 1, 'their two identical cars are now mergeable');
});
test('flow save round-trips through JSON + migrateSave and keeps merge stars and phone state', () => {
  const S = migrateSave(legacy(), NOW); ensurePhone(S); S.cars[0].ms = 2; S.cars[0].basis = 999; S.st.carMerges = 3; S.phone.tut.dismissed.hire = true;
  const back = migrateSave(JSON.parse(JSON.stringify(S)), NOW + 1);
  assert.equal(back.cars[0].ms, 2); assert.equal(back.cars[0].basis, 999); assert.equal(back.st.carMerges, 3); assert.equal(back.phone.tut.dismissed.hire, true);
});
