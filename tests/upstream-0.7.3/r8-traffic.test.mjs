// R8 (0.7.0): OSM lanes/one-ways/speed limits, lane-based IDM traffic, red lights, collisions.
import test from 'node:test';
import { loadBuffaloMap } from './load-map.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildAdjacency, projectLonLat } from '../../js/graph.mjs';
import { buildSignals, signalState } from '../../js/signals.mjs';
import { osmWayLanes, edgeLanes, lanesFor, speedLimit, laneOffset, roadWidth, roadStyle, routeShield, hasPaint, FALLBACK_MPH } from '../../js/roads.mjs';
import { createAmbient, stepAmbient, ambientPose, viewBox, edgeInBox, AMB_MAX_SPEED, AMB_STOP_M } from '../../js/ambient-traffic.mjs';
import { crashAllowed, recordCrash, fleetCrashPlan, fleetCrashReport, CRASH_COOLDOWN_MS, CRASH_MAX_PER_HOUR, FLEET_CRASH_DELAY_MS, ROBOT_CALLINS, FLEET_CALLINS } from '../../js/collisions.mjs';
import { migrateMapFrame } from '../../js/map-frame.mjs';
import { buildRoadDecor } from '../../js/road-render.mjs';
import { migrateSave } from '../../js/save.mjs';
import { AI_DRIVER_ID } from '../../js/ai-driver.mjs';
import { nyLocalToUtc } from '../../js/bagel-pass.mjs';

const T0 = nyLocalToUtc(2026, 11, 15, 12);
const MAP = loadBuffaloMap();
const ADJ = buildAdjacency(MAP);

// ---------- lane / one-way parsing
test('OSM lane + oneway tag parsing', () => {
  assert.deepEqual(osmWayLanes({ highway: 'residential' }), null, 'no lane tags → infer later');
  assert.deepEqual(osmWayLanes({ oneway: 'yes', lanes: '3' }), { f: 3, b: 0 });
  assert.deepEqual(osmWayLanes({ oneway: '-1', lanes: '2' }), { f: 0, b: 2 }, 'oneway=-1 runs against the way');
  assert.deepEqual(osmWayLanes({ highway: 'motorway', lanes: '3' }), { f: 3, b: 0 }, 'motorways are implied one-way');
  assert.deepEqual(osmWayLanes({ junction: 'roundabout', lanes: '1' }), { f: 1, b: 0 });
  assert.deepEqual(osmWayLanes({ lanes: '4' }), { f: 2, b: 2, ct: 0 });
  assert.deepEqual(osmWayLanes({ lanes: '3', 'lanes:forward': '2', 'lanes:backward': '1' }), { f: 2, b: 1, ct: 0 });
  assert.deepEqual(osmWayLanes({ lanes: '5', 'lanes:both_ways': '1' }), { f: 2, b: 2, ct: 1 }, 'centre turn lane');
  assert.deepEqual(osmWayLanes({ lanes: '2;3' }), { f: 1, b: 1, ct: 0 }, 'first value of a list');
});

test('edge lanes: always consistent with ow, fallbacks by class, capped', () => {
  assert.deepEqual(edgeLanes({ hw: 'residential', ow: 0 }), { f: 1, b: 1, ct: 0, src: 'inferred' });
  assert.deepEqual(edgeLanes({ hw: 'primary', ow: 1 }), { f: 2, b: 0, ct: 0, src: 'inferred' });
  assert.deepEqual(edgeLanes({ hw: 'motorway', ow: -1 }), { f: 0, b: 2, ct: 0, src: 'inferred' });
  assert.deepEqual(edgeLanes({ hw: 'trunk', ow: 0 }), { f: 2, b: 2, ct: 0, src: 'inferred' });
  assert.equal(edgeLanes({ hw: 'primary', ow: 1, lf: 0, lb: 3 }).f, 3, 'ow wins over stale lane direction');
  assert.equal(edgeLanes({ hw: 'primary', ow: 1, lf: 0, lb: 3 }).b, 0);
  assert.equal(edgeLanes({ hw: 'motorway', ow: 1, lf: 11 }).f, 6);
  // width grows with lane count; lane offsets sit right of the centre line on two-way roads
  assert.ok(roadWidth({ hw: 'primary', ow: 0, lf: 2, lb: 2 }) > roadWidth({ hw: 'primary', ow: 0, lf: 1, lb: 1 }));
  assert.ok(roadWidth({ hw: 'motorway', ow: 1, lf: 3 }) > roadWidth({ hw: 'motorway', ow: 1, lf: 2 }));
  const two = { hw: 'secondary', ow: 0, lf: 2, lb: 2 };
  assert.ok(laneOffset(two, 1, 0) > 0 && laneOffset(two, 1, 1) > laneOffset(two, 1, 0) && laneOffset(two, -1, 0) > 0);
  const one = { hw: 'primary', ow: 1, lf: 3 };
  assert.ok(Math.abs(laneOffset(one, 1, 1)) < 1e-9 && laneOffset(one, 1, 0) < 0 && laneOffset(one, 1, 2) > 0, 'one-way lanes centred');
  // speed limits: OSM first, then class fallback
  assert.deepEqual(speedLimit({ hw: 'residential', ms: { maxspeed: '30 mph' } }).mph, 30);
  assert.equal(speedLimit({ hw: 'residential', ms: { maxspeed: '30 mph' } }).source, 'osm');
  assert.equal(speedLimit({ hw: 'residential' }).mph, FALLBACK_MPH.residential);
  assert.equal(speedLimit({ hw: 'motorway' }).source, 'fallback');
  assert.equal(roadStyle({ hw: 'motorway' }).kind, 'freeway');
  assert.equal(roadStyle({ hw: 'residential' }).kind, 'local');
  assert.deepEqual(routeShield('I 190'), { text: '190', kind: 'interstate' });
  assert.equal(routeShield('NY 33').kind, 'state');
  assert.equal(hasPaint({ hw: 'residential' }), false, 'quiet side streets have no centre line');
  assert.equal(hasPaint({ hw: 'primary' }), true);
});

test('Buffalo map pack v2: lanes/oneways consistent, expressways tagged, north is up', () => {
  assert.equal(MAP.v, 2); assert.equal(MAP.yDown, true);
  let bad = 0, osm = 0;
  for (const e of MAP.edges) {
    const l = edgeLanes(e);
    if ((e.ow === 1 && (l.b !== 0 || l.f < 1)) || (e.ow === -1 && (l.f !== 0 || l.b < 1)) || ((e.ow | 0) === 0 && (l.f < 1 || l.b < 1))) bad++;
    if (l.src === 'osm') osm++;
  }
  assert.equal(bad, 0);
  assert.ok(osm > 15000, `${osm} edges with OSM lane counts`);
  const refs = new Set(MAP.edges.map((e) => e.r).filter(Boolean));
  for (const r of ['I 190', 'NY 33', 'NY 198']) assert.ok(refs.has(r), r);
  assert.ok(MAP.edges.some((e) => e.r === 'I 190' && e.hw === 'motorway' && edgeLanes(e).f + edgeLanes(e).b >= 3), 'I-190 has 3+ lane carriageways');
  // orientation: Scajaquada (~42.93°N) sits above downtown (~42.885°N) on screen
  const ys = MAP.edges.filter((e) => e.r === 'NY 198').map((e) => MAP.nodes[e.a].y);
  const meanY = ys.reduce((s, y) => s + y, 0) / ys.length;
  assert.ok(Math.abs(meanY - projectLonLat(MAP, 42.932, -78.86).y) < 1500, 'NY 198 where it is');
  assert.ok(projectLonLat(MAP, 42.93, -78.86).y < projectLonLat(MAP, 42.885, -78.875).y, 'north is up');
  assert.ok(MAP.bounds.minY < MAP.bounds.maxY);
  const decor = buildRoadDecor(MAP);
  assert.ok(decor.nSigns > 500 && decor.nShields > 50, `${decor.nSigns} signs, ${decor.nShields} shields`);
});

test('old saves are mirrored into the north-up frame exactly once', () => {
  const S = { cars: [{ x: 10, y: 50, ang: 0.5, wp: [[1, 2, 7], [3, -4, 8]] }], drops: [{ x: 1, y: 9 }] };
  assert.ok(migrateMapFrame(S, MAP));
  assert.deepEqual(S.cars[0], { x: 10, y: -50, ang: -0.5, wp: [[1, -2, 7], [3, 4, 8]] });
  assert.equal(S.drops[0].y, -9);
  assert.equal(migrateMapFrame(S, MAP), false, 'idempotent');
  assert.equal(S.cars[0].y, -50);
});

// ---------- toy maps
function line(n, hw = 'residential', ow = 1, extra = {}) {
  const nodes = Array.from({ length: n + 1 }, (_, i) => ({ x: i * 200, y: 0 }));
  const edges = Array.from({ length: n }, (_, i) => ({ a: i, b: i + 1, hw, ow, l: 200, ...extra }));
  return { nodes, edges };
}
const boxOf = (map) => ({ minX: -100, minY: -100, maxX: map.nodes.at(-1).x + 100, maxY: 100 });
const pos = (c) => c.edge * 200 + c.s;

test('car-following: bumpers never overlap, queues keep a gap (IDM)', () => {
  const map = line(8, 'primary', 1, { lf: 1 }), adj = buildAdjacency(map);
  let red = T0; while (signalState(4, 0, red).state !== 'red') red += 500;
  const signals = { set: new Set([4]) };
  const st = createAmbient();
  const box = boxOf(map), edgeIds = map.edges.map((_, i) => i);
  // a fast car directly behind a slow one + a pile of cars approaching a red light
  for (let i = 0; i < 12; i++) st.cars.push({ id: 100 + i, edge: (i / 4) | 0, dir: 1, lane: 0, len: 14, s: 20 + (i % 4) * 40, v: 5 + (i % 3) * 8, temper: 1, alpha: 1, kind: 'sedan' });
  st.nid = 200;
  for (const ei of edgeIds) st.seeded.set(ei, 0);
  let minGap = Infinity, frames = 0;
  for (let f = 0; f < 1500; f++) {
    stepAmbient(st, map, adj, 1 / 30, { box, edgeIds, signals, now: red + Math.min(f, 600) * 33, timeScale: 2, cap: 40 });
    const cs = [...st.cars].sort((a, b) => pos(b) - pos(a));
    for (let i = 1; i < cs.length; i++) minGap = Math.min(minGap, pos(cs[i - 1]) - pos(cs[i]) - (cs[i - 1].len + cs[i].len) / 2);
    frames++;
  }
  assert.ok(minGap >= 0, `min bumper gap ${minGap.toFixed(2)}m`);
  // the red light built a queue; queued cars are stopped behind the line
  const q = st.cars.filter((c) => c.edge === 3);
  assert.ok(q.length >= 3, `queue of ${q.length}`);
  for (const c of q) assert.ok(c.s + c.len / 2 <= 200 - AMB_STOP_M + 1e-6 && c.v < 0.5);
  assert.equal(st.cars.filter((c) => c.edge >= 4 && c.id < 200).length, 0, 'nobody ran the red');
});

test('red light on a multi-lane road: every lane stops, then all go on green', () => {
  const map = line(2, 'primary', 0, { lf: 2, lb: 2 }), adj = buildAdjacency(map);
  let red = T0; while (signalState(1, 0, red).state !== 'red') red += 500;
  const signals = { set: new Set([1]) };
  const st = createAmbient(); st.nid = 50;
  for (let i = 0; i < 4; i++) st.cars.push({ id: i + 1, edge: 0, dir: 1, lane: i % 2, len: 14, s: 40 + ((i / 2) | 0) * 40, v: 12, temper: 1, alpha: 1 });
  st.seeded.set(0, 0); st.seeded.set(1, 0);
  const opts = { box: boxOf(map), edgeIds: [0, 1], signals, now: red, cap: 4 };
  for (let i = 0; i < 300; i++) stepAmbient(st, map, adj, 0.1, opts);
  for (const c of st.cars.filter((c) => c.id <= 4)) { assert.equal(c.edge, 0); assert.ok(c.s + c.len / 2 <= 200 - AMB_STOP_M + 1e-9, `lane ${c.lane} at ${c.s}`); assert.ok(c.stopped); }
  assert.equal(st.cars.filter((c) => c.id <= 4).length, 4);
  const green = signalState(1, 0, red).nextGreenAt;
  for (let i = 0; i < 200; i++) stepAmbient(st, map, adj, 0.1, { ...opts, now: green + 1000 + i * 100 });
  assert.ok(st.cars.filter((c) => c.id <= 4).every((c) => c.edge === 1), 'all four crossed on green');
});

// ---------- real map
const center = () => {
  const xs = MAP.nodes.map((n) => n.x).sort((a, b) => a - b), ys = MAP.nodes.map((n) => n.y).sort((a, b) => a - b);
  return { x: xs[xs.length >> 1], y: ys[ys.length >> 1] };
};
function runReal(view, frames, dt, { timeScale = 2, now = T0, obstacles = [], check } = {}) {
  const box = viewBox(view);
  const edgeIds = MAP.edges.map((_, i) => i).filter((i) => edgeInBox(MAP, i, box));
  const signals = buildSignals(MAP), st = createAmbient();
  for (let f = 0; f < frames; f++) {
    stepAmbient(st, MAP, ADJ, dt, { box, view, edgeIds, signals, now: now + f * dt * 1000, congestionAt: (ei) => ei % 3, timeScale, obstacles });
    check?.(st, f);
  }
  return st;
}

test('one-way compliance + continuity on real Buffalo streets (2× clock)', () => {
  const c = center(), dt = 1 / 30;
  const view = { minX: c.x - 350, minY: c.y - 350, maxX: c.x + 350, maxY: c.y + 350 };
  let prev = new Map(), checked = 0, wrong = 0, laneBad = 0, hops = 0;
  runReal(view, 1800, dt, {
    check(st) {
      const cur = new Map();
      for (const k of st.cars) {
        const e = MAP.edges[k.edge];
        if (lanesFor(e, k.dir) <= 0) wrong++;
        if (k.lane < 0 || k.lane >= lanesFor(e, k.dir)) laneBad++;
        const p = ambientPose(MAP, k); cur.set(k.id, p);
        const q = prev.get(k.id);
        if (q) { assert.ok(Math.hypot(p.x - q.x, p.y - q.y) <= AMB_MAX_SPEED * 2 * dt + 1e-6, `car ${k.id} jumped`); checked++; }
        hops = Math.max(hops, k.hops || 0);
      }
      prev = cur;
    },
  });
  assert.equal(wrong, 0, 'no car drove against a one-way');
  assert.equal(laneBad, 0, 'every car is in a real lane');
  assert.ok(checked > 20000, `${checked} pose checks`);
  assert.ok(hops >= 2, 'cars turn through intersections');
});

test('collisions: deterministic, rare and capped (cooldown, hourly cap, 1 active)', () => {
  const c = center(), dt = 1 / 15;
  const view = { minX: c.x - 600, minY: c.y - 600, maxX: c.x + 600, maxY: c.y + 600 };
  const log = (st, f, out) => { for (const p of st.popups) if (!out.some((o) => o.at === p.at)) out.push({ at: p.at, text: p.text, x: Math.round(p.x) }); };
  const a = [], b = [];
  const frames = 15 * 60 * 20; // 20 minutes of wall time
  let maxActive = 0;
  runReal(view, frames, dt, { check: (st, f) => { log(st, f, a); maxActive = Math.max(maxActive, st.cars.filter((k) => k.crash && k.crash.until > T0 + f * dt * 1000).length); } });
  runReal(view, frames, dt, { check: (st, f) => log(st, f, b) });
  assert.deepEqual(a, b, 'same inputs → same crashes, same jokes');
  assert.ok(a.length >= 1, `at least one fender-bender in 20 min (${a.length})`);
  assert.ok(a.length <= Math.ceil((20 * 60e3) / CRASH_COOLDOWN_MS) + 1, `rare: ${a.length} in 20 min`);
  for (let i = 1; i < a.length; i++) assert.ok(a[i].at - a[i - 1].at >= CRASH_COOLDOWN_MS, 'cooldown');
  assert.ok(maxActive <= 2, 'one crash (two cars) at a time');
  // caps in isolation
  const st = { cars: [] };
  let t = T0, n = 0;
  for (let i = 0; i < 200; i++, t += 1000) if (crashAllowed(st, t)) { recordCrash(st, t); n++; }
  assert.equal(n, Math.floor(199000 / CRASH_COOLDOWN_MS) + 1);
  const st2 = { cars: [], crash: { last: -Infinity, times: Array.from({ length: CRASH_MAX_PER_HOUR }, (_, i) => T0 + i) } };
  assert.equal(crashAllowed(st2, T0 + 30 * 60e3), false, 'hourly cap');
  assert.equal(crashAllowed(st2, T0 + 61 * 60e3), true, 'cap rolls off after an hour');
  assert.equal(crashAllowed({ cars: [{ crash: { until: T0 + 5000 } }, { crash: { until: T0 + 5000 } }] }, T0), false, 'one active at a time');
});

test('fleet fender-benders: deterministic ~2% of trips, short delay, Boss call-in, cash untouched', () => {
  let hits = 0;
  for (let i = 0; i < 10000; i++) {
    const p = fleetCrashPlan('rt' + i + '-1');
    assert.deepEqual(p, fleetCrashPlan('rt' + i + '-1'));
    if (p) { hits++; assert.ok(p.atM >= 150 && p.atM <= 1250); assert.ok(p.delayMs >= FLEET_CRASH_DELAY_MS[0] && p.delayMs <= FLEET_CRASH_DELAY_MS[1]); }
  }
  assert.ok(hits > 100 && hits < 300, `${hits}/10000`);
  const S = migrateSave(null, T0); S.cash = 1234.5; const before = JSON.stringify({ cash: S.cash, life: S.st });
  const rec = fleetCrashReport(S, { tripId: 'rt9-1', driver: { id: 1, personId: 'p-1', name: 'Dee' }, at: T0 });
  assert.equal(rec.kind, 'fender-bender'); assert.ok(FLEET_CALLINS.includes(rec.text));
  assert.equal(fleetCrashReport(S, { tripId: 'rt9-1', driver: { id: 1, name: 'Dee' }, at: T0 + 5 }), null, 'one call-in per trip');
  assert.equal(JSON.stringify({ cash: S.cash, life: S.st }), before, 'no cash change');
  const robo = fleetCrashReport(S, { tripId: 'rt10-2', driver: { id: 2, personId: AI_DRIVER_ID, name: 'UNIT-82B' }, at: T0 });
  assert.ok(ROBOT_CALLINS.includes(robo.text), 'the robot reports in robot');
});

test('fleet cars are obstacles: ambient cars queue behind them in the curb lane', () => {
  const map = line(2, 'residential', 1, { lf: 1 }), adj = buildAdjacency(map);
  const st = createAmbient(); st.nid = 10;
  st.cars.push({ id: 1, edge: 0, dir: 1, lane: 0, len: 14, s: 20, v: 10, temper: 1, alpha: 1 });
  st.seeded.set(0, 0); st.seeded.set(1, 0);
  const obstacles = [{ edge: 0, dir: 1, s: 150, len: 16, v: 0 }];
  for (let i = 0; i < 400; i++) stepAmbient(st, map, adj, 0.05, { box: boxOf(map), edgeIds: [0, 1], now: T0, cap: 1, obstacles });
  const k = st.cars.find((c) => c.id === 1);
  assert.ok(k.s + 7 <= 150 - 8 + 1e-6, `stopped behind the fleet car (s=${k.s.toFixed(1)})`);
});

test('map pack ships in two parts that stitch back to the full pack', async () => {
  const { splitMap, stitchMap, loadMapPack, MAP_PARTS } = await import('../../js/map-load.mjs');
  const [p1, p2] = splitMap(MAP);
  assert.equal(JSON.stringify(stitchMap(p1, p2)), JSON.stringify(MAP));
  assert.throws(() => stitchMap(p1, { edges: p2.edges.slice(1) }), /expected/);
  for (const u of MAP_PARTS) assert.ok(readFileSync(new URL('../../' + u.slice(2), import.meta.url)).length < 6_000_000, u + ' fits the per-file upload limit');
  const fake = async (u) => ({ ok: true, json: async () => JSON.parse(readFileSync(new URL('../../' + u.slice(2), import.meta.url))) });
  assert.equal((await loadMapPack(fake)).edges.length, MAP.edges.length);
  await assert.rejects(loadMapPack(async () => ({ ok: false, status: 404 })), /HTTP 404/);
});
