import test from 'node:test';
import { loadBuffaloMap } from './load-map.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildAdjacency, astar, edgeCongestion, THREE_BLOCKS_M } from '../../js/graph.mjs';
import { buildEdgeGrid, pathwayTrafficEdgeIds, trafficOverlaySegments } from '../../js/spatial.mjs';
import { isMajorRoad } from '../../js/gps.mjs';

test('tiny map: traffic overlay ids follow hired-driver pathways, not every edge', () => {
  const nodes = Array.from({ length: 40 }, (_, i) => ({ x: i * 100, y: 0 }));
  const edges = [];
  for (let i = 0; i < 39; i++) edges.push({ a: i, b: i + 1, l: 100, ow: 0, al: 0, hw: 'residential' });
  const map = { nodes, edges };
  const grid = buildEdgeGrid(map);
  const carA = { drv: 1, status: 'ok', x: 100, y: 0, pathI: 0, edgePath: [0, 1, 2], wp: [[300, 0, 3]] };
  const carB = { drv: 2, status: 'ok', x: 3500, y: 0, pathI: 0, edgePath: [34, 35, 36], wp: [[3700, 0, 37]] };
  const bench = { drv: null, status: 'ok', x: 2000, y: 0, pathI: 0, edgePath: [20, 21], wp: [] };
  const totaled = { drv: 9, status: 'totaled', x: 2000, y: 0, pathI: 0, edgePath: [20, 21], wp: [] };

  const one = pathwayTrafficEdgeIds(map, [carA], { radiusM: THREE_BLOCKS_M, edgeGrid: grid });
  const two = pathwayTrafficEdgeIds(map, [carA, carB], { radiusM: THREE_BLOCKS_M, edgeGrid: grid });
  const ignored = pathwayTrafficEdgeIds(map, [carA, bench, totaled], { radiusM: THREE_BLOCKS_M, edgeGrid: grid });

  assert.ok(one.length < edges.length, `one driver ${one.length} vs ${edges.length} total`);
  assert.ok(one.includes(0) && one.includes(1) && one.includes(2), 'includes active path');
  assert.equal(one.includes(35), false, 'does not include a far path');
  assert.ok(two.length > one.length, 'second hired driver adds pathway segments');
  assert.ok(two.includes(34) && two.includes(35));
  assert.deepEqual(new Set(ignored), new Set(one), 'unhired and totaled cars do not add traffic segments');
  assert.ok(two.length <= one.length * 3, 'counts stay in the same order as driver count, not city size');

  const cong = (i) => (i === 1 ? 1 : i === 35 ? 2 : 0);
  const overlay1 = trafficOverlaySegments(one, cong);
  const overlay2 = trafficOverlaySegments(two, cong);
  assert.deepEqual(overlay1.yellow, [1]);
  assert.equal(overlay1.red.length, 0);
  assert.deepEqual(overlay2.red, [35]);
  assert.ok(overlay1.considered < edges.length);
  assert.equal(overlay1.drawn, 1);
  assert.equal(overlay2.drawn, 2);
});

test('Buffalo map: considered traffic segments scale with hired drivers, not 83k city edges', () => {
  const map = loadBuffaloMap();
  const adj = buildAdjacency(map);
  const grid = buildEdgeGrid(map);
  const hq = map.hq;
  const majorCount = map.edges.reduce((n, e) => n + (isMajorRoad(e) ? 1 : 0), 0);
  const legacyGps = majorCount;
  const legacyFull = map.edges.length;

  function routeCar(from, to, drv) {
    const r = astar(map, adj, from, to, { congestionAt: () => 0, maxExpanded: 8000 });
    assert.ok(r && r.edges.length > 5, `need a real path ${from}->${to}`);
    const start = map.nodes[from];
    return {
      drv, status: 'ok', x: start.x, y: start.y, pathI: 0, edgePath: r.edges,
      wp: r.path.slice(1).map((ni) => [map.nodes[ni].x, map.nodes[ni].y, ni]),
    };
  }

  // Distinct destinations a few km apart so pathways do not totally overlap.
  const dests = [];
  for (let i = 200; i < map.nodes.length && dests.length < 3; i += 1700) {
    const d = Math.hypot(map.nodes[i].x - map.nodes[hq].x, map.nodes[i].y - map.nodes[hq].y);
    if (d > 1800 && d < 6000) dests.push(i);
  }
  assert.ok(dests.length >= 3, 'need three far destinations');
  const cars = dests.map((to, i) => routeCar(hq, to, i + 1));

  const n1 = pathwayTrafficEdgeIds(map, cars.slice(0, 1), { radiusM: THREE_BLOCKS_M, edgeGrid: grid });
  const n2 = pathwayTrafficEdgeIds(map, cars.slice(0, 2), { radiusM: THREE_BLOCKS_M, edgeGrid: grid });
  const n3 = pathwayTrafficEdgeIds(map, cars, { radiusM: THREE_BLOCKS_M, edgeGrid: grid });
  const none = pathwayTrafficEdgeIds(map, [], { radiusM: THREE_BLOCKS_M, edgeGrid: grid });

  assert.equal(none.length, 0);
  assert.ok(n1.length > 10);
  assert.ok(n1.length < legacyGps / 5, `1 driver ${n1.length} should be far below GPS legacy ${legacyGps}`);
  assert.ok(n1.length < legacyFull / 20, `1 driver ${n1.length} vs full map ${legacyFull}`);
  assert.ok(n2.length > n1.length, `2 drivers ${n2.length} > 1 driver ${n1.length}`);
  assert.ok(n3.length > n2.length, `3 drivers ${n3.length} > 2 drivers ${n2.length}`);
  assert.ok(n3.length < legacyGps / 3, `3 drivers ${n3.length} still far below whole-city major-road scan ${legacyGps}`);

  // A node/edge far from every pathway must not be considered.
  let far = -1;
  for (let i = map.edges.length - 1; i >= 0; i--) {
    if (n3.includes(i)) continue;
    const e = map.edges[i], a = map.nodes[e.a], b = map.nodes[e.b];
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const nearCar = cars.some((c) => Math.hypot(c.x - mid.x, c.y - mid.y) < 2000);
    if (!nearCar) { far = i; break; }
  }
  assert.ok(far >= 0);
  assert.equal(n3.includes(far), false);

  const cong = (i) => edgeCongestion(i, 7, 0, 0.2);
  const overlay = trafficOverlaySegments(n1, cong);
  assert.equal(overlay.considered, n1.length);
  assert.ok(overlay.drawn <= overlay.considered);

  // Stash measurable before/after counts for the report.
  globalThis.__TRAFFIC_COUNTS = {
    legacyFull, legacyGps, one: n1.length, two: n2.length, three: n3.length,
    pathEdges: cars.map((c) => c.edgePath.length),
    overlayDrawn: overlay.drawn,
  };
  console.log('TRAFFIC_COUNTS', globalThis.__TRAFFIC_COUNTS);
});
