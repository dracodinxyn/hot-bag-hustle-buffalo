import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadBuffaloMap } from './upstream-0.7.3/load-map.mjs';
import { polishMap } from '../js/map-load.mjs';
import { projectLonLat } from '../js/graph.mjs';
import {
  placeFlipsCorner, findStreetCrossing, inFlipsQuietZone, edgeTouchesFlipsQuiet,
  stepFlipsCorner, flipBoostMul, FLIPS_LAT, FLIPS_LON, FLIPS_NAME, FLIPS_TOAST,
  FLIPS_BOOST_MUL, FLIPS_BOOST_MS, FLIPS_QUIET_R,
} from '../js/flips-corner.mjs';
import { resetFlavor, applyInsideJokes, flavorTables, flavorSlots, flavorLines, loadingTip } from '../js/buffalo-flavor.mjs';

const MAP = polishMap(loadBuffaloMap());
const F = MAP.flips || placeFlipsCorner(MAP);

test("Flip's Corner sits at Bailey & Broadway, mural set back off the road", () => {
  assert.ok(F, 'tribute must be placed on the polished map');
  const pin = projectLonLat(MAP, FLIPS_LAT, FLIPS_LON);
  const d = Math.hypot(F.ix - pin.x, F.iy - pin.y);
  assert.ok(d < 200, `intersection is ${d.toFixed(0)} m from the Bailey & Broadway pin`);
  assert.equal(MAP.routable.inMain[F.node], 1);
  // Mural is set back from the crossing and from road centerlines.
  const fromXing = Math.hypot(F.mx - F.ix, F.my - F.iy);
  assert.ok(fromXing >= 16, `mural is only ${fromXing.toFixed(1)} m from the intersection`);
  assert.ok((F.roadClear || 0) >= 8, `mural is only ${F.roadClear} m from a road centerline`);
  // The intersection itself is NOT inside the quiet disk (cars may pass the corner).
  assert.equal(inFlipsQuietZone(MAP, F.ix, F.iy), false, 'quiet zone must not swallow the intersection');
  assert.equal(inFlipsQuietZone(MAP, F.mx, F.my), true);
  console.log(`  Flip's Corner @ node ${F.node}, mural ${fromXing.toFixed(0)} m set back, ${F.roadClear.toFixed(1)} m off the centerline`);
});

test("passing the corner grants a short hustle boost; mid-route cars are just passing", () => {
  const S = { econ: {} };
  const now = 1_000_000;
  const car = { id: 7, status: 'ok', x: F.ix, y: F.iy, st: 'toDrop' };
  const ev = stepFlipsCorner(S, [car], now, MAP);
  assert.equal(ev.length, 1);
  assert.equal(ev[0].kind, 'flip-wave');
  assert.equal(ev[0].text, FLIPS_TOAST);
  assert.equal(flipBoostMul(S, now + 1000), FLIPS_BOOST_MUL);
  assert.equal(flipBoostMul(S, now + FLIPS_BOOST_MS + 1), 1);
  // Still inside: no re-trigger.
  assert.equal(stepFlipsCorner(S, [car], now + 5000, MAP).length, 0);
  // Copy stays warm and has none of the forbidden notes.
  const blob = (FLIPS_NAME + ' ' + FLIPS_TOAST).toLowerCase();
  assert.doesNotMatch(blob, /died|death|killed|wheelchair|crash|collision|rest in|memorial/);
  assert.match(FLIPS_TOAST, /keep hustling/i);
});

test('Buffalo flavor tables have every slot, and stay trademark-safe', () => {
  resetFlavor();
  const tables = flavorTables();
  for (const slot of flavorSlots()) {
    assert.ok((tables[slot] || []).length >= 3, `missing ${slot}`);
  }
  const blob = flavorSlots().flatMap((s) => flavorLines(s)).join('\n');
  assert.doesNotMatch(blob, /Buffalo wings/i);
  assert.doesNotMatch(blob, /Tim Hortons/i);
  assert.match(blob, /Go Bills/i);
  assert.match(blob, /pop, not soda/i);
  assert.match(loadingTip(1), /\S/);
  const n = applyInsideJokes({ pedestrianShout: ['Extra local line!'] });
  assert.ok(n.pedestrianShout.some((r) => r.text === 'Extra local line!'));
  resetFlavor();
});
