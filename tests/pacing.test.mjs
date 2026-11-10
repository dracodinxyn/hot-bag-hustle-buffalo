import test from 'node:test';
import assert from 'node:assert/strict';
import { loadMap, simulateBefore, simulateAfter } from '../tools/pacing-sim.mjs';

const map = await loadMap();
const before = simulateBefore(map), after = simulateAfter(map);

test('pacing: first delivery is at least 5× faster and needs no menus', () => {
  assert.ok(after.firstDelivery.seconds * 5 <= before.firstDelivery.seconds, `${after.firstDelivery.seconds}s vs ${before.firstDelivery.seconds}s`);
  assert.ok(after.firstDelivery.seconds <= 15);
  assert.equal(after.firstDelivery.menus, 0);
  assert.ok(after.firstDelivery.taps < before.firstDelivery.taps);
});
test('pacing: first car merge happens inside the first minute (did not exist before)', () => {
  assert.equal(before.firstCarMerge.seconds, null);
  assert.ok(after.firstCarMerge.seconds > 0 && after.firstCarMerge.seconds <= 60);
});
test('pacing: first upgrade is prompted, menu-free and within the first minute', () => {
  assert.equal(before.firstUpgrade.prompted, false); assert.equal(after.firstUpgrade.prompted, true);
  assert.equal(after.firstUpgrade.menus, 0); assert.ok(after.firstUpgrade.seconds <= 60);
});
test('pacing: early rookie trips are short (seconds, not minutes)', () => {
  assert.ok(after.tripSecondsMedian < 20 && before.tripSecondsMedian > 60);
});
