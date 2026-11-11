/**
 * Metro pack wired into the game: precomputed routable (no cul-de-sac bulbs),
 * Dean's 3-lanes-each-way highway rule, First Ward HQ, Flip's Corner, no-stuck fleet.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadBigMap, dirFetch, resolveSavedCar } from '../js/bigmap-load.mjs';
import { polishMap, isBigMap } from '../js/map-load.mjs';
import { isHighwayMainline, MAINLINE_LANES } from '../js/highway.mjs';
import { isRamp } from '../js/roads.mjs';
import { simulateFleet } from '../js/routable.mjs';
import { HQ_LAT, HQ_LON } from '../js/map-hq.mjs';
import { inFlipsQuietZone, FLIPS_LAT, FLIPS_LON } from '../js/flips-corner.mjs';
import { projectLonLat } from '../js/graph.mjs';

const DIR = fileURLToPath(new URL('../data/bigmap/', import.meta.url));
const fetchFn = await dirFetch(DIR);
const RAW = await loadBigMap({ base: '', fetchFn });
const rawN = RAW.nodes.length, rawE = RAW.edges.length;
const t0 = performance.now();
const MAP = polishMap(RAW);
const polishMs = performance.now() - t0;

function nodeLatLon(map, i) {
  const n = map.nodes[i], o = map.origin, m = map.metersPerDeg;
  return { lat: o.lat - n.y / m.lat, lon: o.lon + n.x / m.lon };
}

test('metro pack polish skips cul-de-sac bulbs and uses precomputed SCC', () => {
  assert.equal(isBigMap(MAP), true);
  assert.equal(MAP.nodes.length, rawN, 'connectMap must not append nodes on the metro pack');
  assert.equal(MAP.edges.length, rawE);
  assert.ok(MAP.routable, 'installRoutable should have run');
  assert.ok(MAP.routable.inMain[MAP.hq] === 1);
  assert.ok(MAP.routable.dropNodes.length > 100000);
  assert.ok(MAP.highway?.medians?.length > 50, 'median segments exist after lane normalisation');
  assert.ok(polishMs < 8000, `polish took ${polishMs.toFixed(0)} ms`);
  console.log(`  polish ${polishMs.toFixed(0)} ms; nodes ${MAP.nodes.length}; drops ${MAP.routable.dropNodes.length}; medians ${MAP.highway.medians.length}`);
});

test('Dean’s highway rule: mainline is 3 lanes each way; ramps are 1 or 2', () => {
  let main = 0, badMain = 0, ramps = 0, badRamp = 0;
  for (const e of MAP.edges) {
    if (isHighwayMainline(e)) {
      main++;
      const n = (e.lf ?? 0) || (e.lb ?? 0);
      // After installHighwayLayout, travel-direction lanes are MAINLINE_LANES (3).
      const travel = e.ow === -1 ? (e.lb ?? 0) : (e.lf ?? 0);
      if (travel !== MAINLINE_LANES && (e.lf !== MAINLINE_LANES && e.lb !== MAINLINE_LANES)) badMain++;
    } else if (isRamp(e)) {
      ramps++;
      const n = Math.max(e.lf || 0, e.lb || 0, 1);
      if (n < 1 || n > 2) badRamp++;
    }
  }
  assert.ok(main > 500, `few mainline edges: ${main}`);
  assert.equal(badMain, 0, `mainline edges not 3 lanes: ${badMain} of ${main}`);
  assert.ok(ramps > 50);
  assert.equal(badRamp, 0, `ramps outside 1–2 lanes: ${badRamp} of ${ramps}`);
  console.log(`  mainline ${main}, ramps ${ramps}`);
});

test('HQ stays the Old First Ward garage; Flip’s Corner still maps', () => {
  const ll = nodeLatLon(MAP, MAP.hq);
  const pin = projectLonLat(MAP, HQ_LAT, HQ_LON);
  const hq = MAP.nodes[MAP.hq];
  const d = Math.hypot(hq.x - pin.x, hq.y - pin.y);
  assert.ok(d < 200, `HQ is ${d.toFixed(0)} m from the First Ward pin (${ll.lat.toFixed(5)},${ll.lon.toFixed(5)})`);
  assert.equal(MAP.routable.inMain[MAP.hq], 1);
  const F = MAP.flips;
  assert.ok(F, "Flip's Corner must be placed on the metro pack");
  const fpin = projectLonLat(MAP, FLIPS_LAT, FLIPS_LON);
  const fd = Math.hypot(F.ix - fpin.x, F.iy - fpin.y);
  assert.ok(fd < 250, `Flip's intersection is ${fd.toFixed(0)} m from Bailey & Broadway`);
  assert.equal(MAP.routable.inMain[F.node], 1);
  assert.equal(inFlipsQuietZone(MAP, F.mx, F.my), true);
  console.log(`  HQ node ${MAP.hq} ${ll.lat.toFixed(5)},${ll.lon.toFixed(5)} (${d.toFixed(0)} m); Flip's node ${F.node}, ${fd.toFixed(0)} m from pin`);
});

test('no stuck cars on the metro pack: fleet sim completes trips, tows == 0', () => {
  const t1 = performance.now();
  const r = simulateFleet(MAP, { cars: 12, hours: 2, rnd: () => {
    // deterministic-enough: use a cheap LCG
    return (simulateFleet._s = ((simulateFleet._s || 1) * 1664525 + 1013904223) >>> 0) / 2 ** 32;
  } });
  const ms = performance.now() - t1;
  assert.equal(r.tows, 0, `tows ${r.tows}`);
  assert.equal(r.stuck || r.stuckEvents || 0, 0);
  assert.ok((r.trips || r.completed || 0) > 50, `too few trips: ${JSON.stringify(r)}`);
  console.log(`  fleet: ${JSON.stringify(r)} in ${ms.toFixed(0)} ms`);
});

test('resolveSavedCar re-anchors a v2-pack car by x/y; packId is recorded', () => {
  const p = MAP.nodes[MAP.hq];
  const car = { id: 1, x: p.x + 8, y: p.y - 4, node: 13866, wp: [1], path: [1] };
  assert.equal(resolveSavedCar(MAP, car, 'buffalo-v2'), true);
  assert.notEqual(car.node, 13866);
  assert.equal(MAP.routable.inMain[car.node], 1);
  assert.ok(Math.hypot(car.x - p.x, car.y - p.y) < 80);
  assert.ok(MAP.packId);
});

test('mobile-sized viewport: tile ensureView is cheap', async () => {
  const hq = MAP.nodes[MAP.hq];
  const z = 0.9, w = 390, h = 844;
  const view = { minX: hq.x - (w / 2) / z, maxX: hq.x + (w / 2) / z, minY: hq.y - (h / 2) / z, maxY: hq.y + (h / 2) / z };
  const t1 = performance.now();
  const tiles = await MAP.tiles.ensureView(view.minX, view.minY, view.maxX, view.maxY, 800);
  const ms = performance.now() - t1;
  const vis = MAP.tiles.visible(view.minX, view.minY, view.maxX, view.maxY);
  assert.ok(tiles.length > 0 && vis.length > 0);
  assert.ok(ms < 2000, `ensureView took ${ms.toFixed(0)} ms for ${tiles.length} tiles`);
  console.log(`  mobile 390×844 @z=0.9: ${vis.length} tiles in ${ms.toFixed(0)} ms, heap ${(process.memoryUsage().heapUsed / 1e6).toFixed(0)} MB`);
});
