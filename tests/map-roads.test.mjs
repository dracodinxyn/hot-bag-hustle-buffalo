/**
 * 0.8.1 map polish: finished streets, consistent 3-lane highways with a median,
 * and a traffic-safety simulation (no overlapping sprites, no wrong-way lanes).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadBuffaloMap } from './upstream-0.7.3/load-map.mjs';
import { polishMap } from '../js/map-load.mjs';
import { danglingInterior, EDGE_TOL_M } from '../js/map-connect.mjs';
import { isHighwayMainline, MAINLINE_LANES, shiftedEnds } from '../js/highway.mjs';
import { edgeLanes, lanesFor, isRamp, isFreeway } from '../js/roads.mjs';
import { buildAdjacency } from '../js/graph.mjs';
import {
  createAmbient, stepAmbient, ambientPose, carBody, bodiesOverlap, viewBox, edgeInBox,
} from '../js/ambient-traffic.mjs';

const MAP = polishMap(loadBuffaloMap());
const ADJ = buildAdjacency(MAP);

test('polishMap is idempotent and keeps original node indices', () => {
  const n = MAP.nodes.length, e = MAP.edges.length, hq = MAP.hq;
  assert.equal(MAP.nodes[0].x, loadBuffaloMap().nodes[0].x, 'node 0 stays put (fresh raw map)');
  polishMap(MAP);
  assert.equal(MAP.nodes.length, n);
  assert.equal(MAP.edges.length, e);
  assert.equal(MAP.hq, hq);
  assert.ok(MAP._polished);
  assert.ok(MAP.color?.nBlock > 100, 'city blocks were built');
  assert.ok((MAP.highway?.medians?.length || 0) > 50, 'median segments exist');
});

test('no dangling road endpoints except at the map edge', () => {
  const dang = danglingInterior(MAP, EDGE_TOL_M);
  assert.equal(dang.length, 0, `interior danglers: ${dang.slice(0, 8)}`);
});

test('highway mainline is 3 lanes in the travel direction; ramps are 1 or 2', () => {
  let main = 0, badMain = 0, ramps = 0, badRamp = 0;
  const samples = [];
  for (const e of MAP.edges) {
    const l = edgeLanes(e);
    if (isHighwayMainline(e)) {
      main++;
      const travel = (e.ow | 0) === -1 ? l.b : l.f;
      const other = (e.ow | 0) === -1 ? l.f : l.b;
      if (travel !== MAINLINE_LANES || other !== 0) {
        badMain++;
        if (samples.length < 5) samples.push({ hw: e.hw, r: e.r, lf: l.f, lb: l.b, ow: e.ow });
      }
    } else if (isRamp(e)) {
      ramps++;
      const n = Math.max(l.f, l.b);
      if (n < 1 || n > 2) { badRamp++; if (samples.length < 8) samples.push({ hw: e.hw, lf: l.f, lb: l.b }); }
    }
  }
  assert.ok(main > 200, `expected a real expressway network, got ${main} mainline edges`);
  assert.equal(badMain, 0, `mainline not 3 lanes: ${JSON.stringify(samples)}`);
  assert.equal(badRamp, 0, `ramps not 1–2 lanes: ${JSON.stringify(samples)}`);
  assert.ok(ramps > 50);
});

function simulateAt(cx, cy, seconds = 25, half = 220) {
  const view = { minX: cx - half, maxX: cx + half, minY: cy - half, maxY: cy + half };
  const box = viewBox(view, 80);
  const edgeIds = [];
  for (let i = 0; i < MAP.edges.length; i++) if (edgeInBox(MAP, i, box)) edgeIds.push(i);
  const state = createAmbient();
  const now0 = Date.UTC(2026, 10, 11, 17, 30); // rush-ish evening, NY
  let now = now0;
  const dt = 0.1;
  const steps = Math.ceil(seconds / dt);
  let maxCars = 0;
  for (let s = 0; s < steps; s++) {
    now += dt * 1000;
    stepAmbient(state, MAP, ADJ, dt, {
      box, view, edgeIds, congestionAt: () => 0, signals: null, now, timeScale: 1,
    });
    maxCars = Math.max(maxCars, state.cars.filter((c) => !c.dead).length);
  }
  const cars = state.cars.filter((c) => !c.dead);
  const overlaps = [];
  const bodies = cars.map((c) => {
    const p = ambientPose(MAP, c);
    return { c, p, b: carBody(p, c.len, c.wid) };
  });
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i], b = bodies[j];
      if (bodiesOverlap(a.b, b.b, -0.15)) {
        // cars on different grades (bridge over street) may share a screen spot
        const ea = MAP.edges[a.c.edge], eb = MAP.edges[b.c.edge];
        const ga = (ea?.br ? 1 : 0) - (ea?.tn ? 1 : 0) + (ea?.hw === 'motorway' ? 0.5 : 0);
        const gb = (eb?.br ? 1 : 0) - (eb?.tn ? 1 : 0) + (eb?.hw === 'motorway' ? 0.5 : 0);
        if (ga === gb || (ga === 0 && isRamp(ea)) || (gb === 0 && isRamp(eb))) {
          overlaps.push([a.c.id, b.c.id]);
        }
      }
    }
  }
  const wrongWay = [];
  for (const { c } of bodies) {
    const e = MAP.edges[c.edge];
    if (!e) continue;
    if (lanesFor(e, c.dir) <= 0) wrongWay.push({ id: c.id, dir: c.dir, lf: e.lf, lb: e.lb, ow: e.ow });
    const n = lanesFor(e, c.dir);
    if (n > 0 && (c.lane < 0 || c.lane >= n)) wrongWay.push({ id: c.id, lane: c.lane, n });
  }
  return { cars: cars.length, maxCars, overlaps, wrongWay, edgeIds: edgeIds.length };
}

test('simulated traffic does not overlap or sit in an opposite-direction lane', () => {
  // I-190 near HQ (the “3 lanes, no median” shot) and a downtown grid around HQ.
  const hq = MAP.nodes[MAP.hq];
  const a = simulateAt(-5956, 3467, 20, 240);
  const b = simulateAt(hq.x, hq.y, 20, 200);
  assert.ok(a.maxCars + b.maxCars >= 8, `expected traffic to spawn, got ${a.maxCars}+${b.maxCars} (edges ${a.edgeIds},${b.edgeIds})`);
  assert.equal(a.wrongWay.length, 0, `wrong-way on I-190: ${JSON.stringify(a.wrongWay.slice(0, 5))}`);
  assert.equal(b.wrongWay.length, 0, `wrong-way downtown: ${JSON.stringify(b.wrongWay.slice(0, 5))}`);
  assert.equal(a.overlaps.length, 0, `overlaps on I-190: ${JSON.stringify(a.overlaps.slice(0, 8))} of ${a.cars} cars`);
  assert.equal(b.overlaps.length, 0, `overlaps downtown: ${JSON.stringify(b.overlaps.slice(0, 8))} of ${b.cars} cars`);
});
