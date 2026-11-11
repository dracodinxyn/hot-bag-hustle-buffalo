import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadBuffaloMap } from './upstream-0.7.3/load-map.mjs';
import { polishMap } from '../js/map-load.mjs';
import { buildAdjacency } from '../js/graph.mjs';
import {
  createAmbient, stepAmbient, ambientPose, carBody, bodiesOverlap, viewBox, AMB_CAP,
} from '../js/ambient-traffic.mjs';
import { createPeds, stepPeds, pedBody, pedestriansOverlapCars, PED_CAP } from '../js/pedestrians.mjs';
import { inFlipsQuietZone } from '../js/flips-corner.mjs';
import { edgesInAABB, buildEdgeGrid } from '../js/spatial.mjs';

const MAP = polishMap(loadBuffaloMap());
const ADJ = buildAdjacency(MAP);
const GRID = buildEdgeGrid(MAP);

function simulate(cx, cy, seconds = 16, half = 200) {
  const view = { minX: cx - half, maxX: cx + half, minY: cy - half, maxY: cy + half };
  const box = viewBox(view, 40);
  const edgeIds = edgesInAABB(GRID, box.minX, box.minY, box.maxX, box.maxY);
  const amb = createAmbient();
  const peds = createPeds();
  const dt = 0.1;
  for (let t = 0; t < seconds; t += dt) {
    stepAmbient(amb, MAP, ADJ, dt, {
      box, view, edgeIds, now: t * 1000, cap: AMB_CAP, timeScale: 1, obstacles: [],
    });
    const cars = amb.cars.filter((a) => !a.out).map((a) => {
      const p = ambientPose(MAP, a);
      return { id: a.id, x: p.x, y: p.y, ang: p.ang, len: a.len || 5, wid: a.wid || 2 };
    });
    stepPeds(peds, MAP, dt, { box, edgeIds, now: t * 1000, obstacles: cars });
  }
  const cars = amb.cars.filter((a) => !a.out && a.alpha > 0.2);
  const overlaps = [];
  for (let i = 0; i < cars.length; i++) {
    const a = cars[i], pa = ambientPose(MAP, a);
    const ba = carBody(pa, a.len, a.wid);
    for (let j = i + 1; j < cars.length; j++) {
      const b = cars[j], pb = ambientPose(MAP, b);
      if (bodiesOverlap(ba, carBody(pb, b.len, b.wid), -0.2)) overlaps.push([a.id, b.id]);
    }
  }
  const posed = cars.map((a) => {
    const p = ambientPose(MAP, a);
    return { id: a.id, x: p.x, y: p.y, ang: p.ang, len: a.len || 5, wid: a.wid || 2 };
  });
  const pedHits = pedestriansOverlapCars(peds.people, posed, 0);
  const quiet = peds.people.filter((p) => inFlipsQuietZone(MAP, p.x, p.y, 0));
  const pedPed = [];
  for (let i = 0; i < peds.people.length; i++) {
    for (let j = i + 1; j < peds.people.length; j++) {
      const a = peds.people[i], b = peds.people[j];
      if (Math.hypot(a.x - b.x, a.y - b.y) < 1.0) pedPed.push([a.id, b.id]);
    }
  }
  return { cars: cars.length, peds: peds.people.length, overlaps, pedHits, quiet, pedPed };
}

test('pedestrians appear on sidewalks, skip Flip’s quiet disk, and never overlap cars or each other', () => {
  const hq = MAP.nodes[MAP.hq];
  const F = MAP.flips;
  const a = simulate(hq.x, hq.y, 16, 220);
  const b = simulate(F.ix, F.iy, 16, 160);
  assert.ok(a.peds > 0, 'no pedestrians near the new HQ');
  assert.ok(b.peds > 0, 'no pedestrians near Flip’s Corner (outside the quiet disk)');
  assert.equal(a.quiet.length, 0);
  assert.equal(b.quiet.length, 0);
  assert.equal(a.pedHits.length, 0, `ped-car overlaps at HQ: ${JSON.stringify(a.pedHits.slice(0, 6))}`);
  assert.equal(b.pedHits.length, 0, `ped-car overlaps at Flip’s: ${JSON.stringify(b.pedHits.slice(0, 6))}`);
  assert.equal(a.pedPed.length, 0);
  assert.equal(b.pedPed.length, 0);
  assert.ok(a.cars >= 8, `expected thicker traffic near HQ, got ${a.cars}`);
  assert.equal(a.overlaps.length, 0, `ambient overlaps at HQ: ${JSON.stringify(a.overlaps.slice(0, 8))} of ${a.cars}`);
  assert.equal(b.overlaps.length, 0, `ambient overlaps at Flip’s: ${JSON.stringify(b.overlaps.slice(0, 8))} of ${b.cars}`);
  assert.ok(AMB_CAP >= 200);
  assert.ok(PED_CAP >= 40);
  console.log(`  HQ traffic ${a.cars} cars / ${a.peds} peds; Flip’s ${b.cars} cars / ${b.peds} peds`);
});
