import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadBuffaloMap } from './upstream-0.7.3/load-map.mjs';
import { polishMap } from '../js/map-load.mjs';
import { buildAdjacency, astar, nearestNode, strongComponents } from '../js/graph.mjs';
import {
  installRoutable, planEndpoints, pickupDropPath, simulateFleet,
  legacyRandomDropNode, LOCAL_HW, randomDropNode, poiNode, snapToMain,
} from '../js/routable.mjs';

const RAW = loadBuffaloMap();
const MAP = polishMap(loadBuffaloMap());
const R = MAP.routable;
assert.ok(R, 'polishMap installs the routable index');

function mulberry(a) {
  return () => {
    let t = a += 0x6D2B79F5;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

test('installRoutable builds the main SCC + drop index in well under 1s', () => {
  assert.ok(R.buildMs < 1000, `build took ${R.buildMs.toFixed(1)} ms`);
  assert.equal(R.nNodes, MAP.nodes.length);
  assert.ok(R.scc.mainSize / MAP.nodes.length > 0.95);
  assert.ok(R.dropNodes.length > 10_000, `only ${R.dropNodes.length} drop nodes`);
  assert.equal(R.inMain[MAP.hq], 1, 'HQ is in the main SCC');
  assert.equal(R.inMain[MAP.rival], 1, 'rival HQ is in the main SCC');
  // Rebuild is idempotent and does not change node indices.
  const hq = MAP.hq, n = MAP.nodes.length;
  installRoutable(MAP);
  assert.equal(MAP.hq, hq);
  assert.equal(MAP.nodes.length, n);
  console.log(`  routable: build ${R.buildMs.toFixed(1)}ms (scc ${R.sccMs.toFixed(1)}ms), SCCs ${R.scc.n}, main ${R.scc.mainSize}/${R.nNodes} (${(R.scc.mainSize / R.nNodes * 100).toFixed(2)}%), drop nodes ${R.dropNodes.length}`);
});

test('legacy 40-sample drop still falls back to HQ a lot (before numbers)', () => {
  const rnd = mulberry(7);
  const foods = R.food;
  let hqHits = 0, n = 10_000;
  for (let i = 0; i < n; i++) {
    const p = foods[i % foods.length];
    const d = legacyRandomDropNode(MAP, p.x, p.y, rnd);
    if (d === MAP.hq) hqHits++;
  }
  const pct = hqHits / n;
  console.log(`  BEFORE (legacy 40-sample from food POIs): ${hqHits}/${n} drops were HQ (${(pct * 100).toFixed(2)}%)`);
  // Document the bug: this was the "over a third of deliveries go to HQ" failure.
  assert.ok(pct > 0.15, 'legacy sampler should still demonstrate the HQ fallback bug');
});

test('10,000 trip plans: never HQ, always main-SCC local roads, distance in band', () => {
  const rnd = mulberry(99);
  const N = 10_000;
  let hqHits = 0, badScc = 0, badLocal = 0, inBand = 0, widened = 0, same = 0;
  const dists = [];
  for (let i = 0; i < N; i++) {
    const food = R.food[i % R.food.length];
    const from = { x: food.x, y: food.y, node: food.node };
    const plan = planEndpoints(MAP, from, { rnd, avoid: i > 0 ? `${food.c}:${food.x},${food.y}` : null, passenger: i % 7 === 0 });
    const pn = MAP.nodes[plan.pick], dn = MAP.nodes[plan.drop];
    const d = Math.hypot(dn.x - pn.x, dn.y - pn.y);
    dists.push(d);
    if (plan.drop === MAP.hq) hqHits++;
    if (!R.inMain[plan.pick] || !R.inMain[plan.drop]) badScc++;
    if (!R.isDrop[plan.pick] || !R.isDrop[plan.drop]) badLocal++;
    if (plan.pick === plan.drop) same++;
    if (d >= 80 && d <= 1200) inBand++;
    else if (d >= 1) widened++;
  }
  dists.sort((a, b) => a - b);
  const pctBand = (inBand / N * 100).toFixed(2);
  console.log(`  AFTER ${N} plans: HQ hits ${hqHits}, out-SCC ${badScc}, not-local ${badLocal}, same ${same}, in 80–1200m ${inBand} (${pctBand}%), widened ${widened}; dist p50=${dists[N >> 1] | 0}m p95=${dists[(N * 0.95) | 0] | 0}m`);
  assert.equal(hqHits, 0, '0% of drops may be HQ');
  assert.equal(badScc, 0, 'every endpoint must sit in the main SCC');
  assert.equal(badLocal, 0, 'every endpoint must be on a local road');
  assert.equal(same, 0, 'pick and drop must differ');
  // Prefer the 80–1200 m band; a handful of widens is OK in sparse corners, never a miss.
  assert.ok(inBand + widened === N);
  assert.ok(inBand / N >= 0.98, `expected ≥98% of drops in the 80–1200 m band, got ${pctBand}%`);
});

test('every POI and HQ maps to a main-SCC node', () => {
  let out = 0, missing = 0;
  for (const p of MAP.pois) {
    const ni = Number.isInteger(p.node) ? p.node : poiNode(MAP, p);
    if (!Number.isInteger(ni)) { missing++; continue; }
    if (!R.inMain[ni]) out++;
    const snap = nearestNode(MAP, p.x, p.y); // default = main SCC
    assert.equal(R.inMain[snap], 1, `nearestNode for POI ${p.c} @ ${p.x},${p.y} left the main SCC`);
  }
  assert.equal(missing, 0);
  assert.equal(out, 0, `${out} POIs snapped outside the main SCC`);
  assert.equal(R.inMain[MAP.hq], 1);
  assert.equal(R.inMain[MAP.rival], 1);
  // Raw-pack comparison (parent audit): some POIs used to snap outside the SCC.
  const rawAdj = buildAdjacency(RAW);
  const rawScc = strongComponents(rawAdj);
  let rawOut = 0;
  for (const p of RAW.pois) {
    const ni = nearestNode(RAW, p.x, p.y, { main: false });
    if (rawScc.comp[ni] !== rawScc.main) rawOut++;
  }
  console.log(`  POI snaps outside main SCC: raw pack ${rawOut}/${RAW.pois.length} → after ${out}/${MAP.pois.length}; HQ in main: yes`);
  console.log(`  raw SCC: ${rawScc.n} components, main ${rawScc.mainSize}/${RAW.nodes.length} (${(rawScc.mainSize / RAW.nodes.length * 100).toFixed(2)}%)`);
});

test('A* finds a route for 1,000 random valid pick/drop pairs within budget', () => {
  const rnd = mulberry(123);
  const adj = MAP.adj;
  let fail = 0, over = 0, expanded = 0;
  const t0 = performance.now();
  for (let i = 0; i < 1000; i++) {
    const a = R.dropNodes[(rnd() * R.dropNodes.length) | 0];
    const b = randomDropNode(MAP, MAP.nodes[a].x, MAP.nodes[a].y, { rnd, from: a, exclude: [a] });
    const res = pickupDropPath(MAP, a, b, adj, { maxExpanded: 40000 });
    if (!res) fail++;
    else {
      if (res.expanded > 40000) over++;
      expanded += res.expanded || 0;
    }
  }
  const ms = performance.now() - t0;
  console.log(`  1000 A*: fail ${fail}, over budget ${over}, avg expanded ${(expanded / (1000 - fail) | 0)}, ${ms.toFixed(0)} ms`);
  assert.equal(fail, 0, 'every valid pick/drop pair must be reachable');
  assert.equal(over, 0);
});

test("no stuck cars: fleet sim completes trips, never idle/unrouted too long, tow count == 0", () => {
  R.towCount = 0;
  const t0 = performance.now();
  const sim = simulateFleet(MAP, { cars: 8, hours: 2, speed: 16, dt: 5, idleLimit: 120, rnd: mulberry(3) });
  const ms = performance.now() - t0;
  console.log(`  fleet: ${sim.trips} trips, ${sim.plans} plans, tows ${sim.tows}, stuck ${sim.stuck} (maxIdle ${sim.maxIdle}s) in ${ms.toFixed(0)} ms`);
  assert.ok(sim.trips >= 8, `expected the fleet to finish many trips, got ${sim.trips}`);
  assert.equal(sim.tows, 0);
  assert.equal(sim.towCount, 0);
  assert.equal(sim.stuck, 0);
  assert.ok(sim.maxIdle <= 120);
});

test('nearestNode uses the grid and snapToMain repairs off-SCC nodes', () => {
  const hq = MAP.nodes[MAP.hq];
  const g = nearestNode(MAP, hq.x, hq.y);
  const scan = nearestNode(MAP, hq.x, hq.y, { grid: null, main: false });
  // Both should be very close to HQ (the HQ node itself).
  assert.equal(g, MAP.hq);
  assert.equal(scan, MAP.hq);
  // A node outside the main SCC (if any) snaps inward.
  let outsider = -1;
  for (let i = 0; i < MAP.nodes.length; i++) if (!R.inMain[i]) { outsider = i; break; }
  if (outsider >= 0) {
    const s = snapToMain(MAP, outsider);
    assert.equal(R.inMain[s], 1);
    assert.notEqual(s, outsider);
  }
});
