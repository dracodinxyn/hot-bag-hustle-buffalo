// R8.1 "traffic is real now, again": no overlaps anywhere, no permanent jams, no glitches.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAdjacency } from '../../js/graph.mjs';
import { buildSignals } from '../../js/signals.mjs';
import { rank } from '../../js/roads.mjs';
import {
  createAmbient, stepAmbient, ambientPose, carBody, bodiesOverlap, edgesCanTouch, ghostPair, canonicalEdge,
  viewBox, edgeInBox, pointInBox, VIEW_MARGIN_M, AMB_MAX_SPEED, AMB_TURN_RATE, AMB_QUEUE_STUCK_S, AMB_FADE_OUT_S,
} from '../../js/ambient-traffic.mjs';
import { loadBuffaloMap } from './load-map.mjs';

const MAP = loadBuffaloMap(), ADJ = buildAdjacency(MAP), SIG = buildSignals(MAP);
const T_RUSH = Date.UTC(2026, 10, 10, 22); // 5 pm in Buffalo
const AREAS = { hq: [-5607, 3147], downtown: [-4700, 3500], i190x198: [-7131, -1452] };
const DT = 1 / 30, TS = 2;
function area([x, y], hx = 280, hy = 560) {
  const view = { minX: x - hx, maxX: x + hx, minY: y - hy, maxY: y + hy };
  const box = viewBox(view, VIEW_MARGIN_M / 0.7);
  const edgeIds = MAP.edges.map((_, i) => i).filter((i) => edgeInBox(MAP, i, box));
  return { view, box, edgeIds };
}
const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
function overlaps(st) {
  const B = st.cars.map((c) => ({ c, b: carBody(ambientPose(MAP, c), c.len, c.wid) }));
  const G = new Map(), out = [];
  for (const o of B) { const k = Math.floor(o.b.x / 30) * 100003 + Math.floor(o.b.y / 30); (G.get(k) || G.set(k, []).get(k)).push(o); }
  for (const o of B) {
    const gx = Math.floor(o.b.x / 30), gy = Math.floor(o.b.y / 30);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of G.get((gx + i) * 100003 + gy + j) || []) {
      if (q.c.id <= o.c.id || !bodiesOverlap(o.b, q.b)) continue;
      if (!edgesCanTouch(MAP, o.c.edge, q.c.edge) || ghostPair(o.c, q.c)) continue; // bridge over street
      out.push([o.c.id, q.c.id]);
    }
  }
  return out;
}

test('no two ambient car bodies ever overlap (dense rush hour, 3 busy areas, 2400 steps each)', () => {
  for (const [name, xy] of Object.entries(AREAS)) {
    const { view, box, edgeIds } = area(xy);
    const st = createAmbient();
    let bad = 0, first = null, peak = 0;
    for (let f = 0; f < 2400; f++) {
      stepAmbient(st, MAP, ADJ, DT, { box, view, edgeIds, signals: SIG, now: T_RUSH + f * DT * 1000, congestionAt: () => 2, timeScale: TS });
      const o = overlaps(st); if (o.length) { bad += o.length; first ||= { f, o: o[0] }; }
      peak = Math.max(peak, st.cars.length);
    }
    assert.equal(bad, 0, `${name}: overlapping pair-frames (first ${JSON.stringify(first)})`);
    assert.ok(peak >= 60, `${name}: should still be real traffic (${peak})`);
  }
});

test('no permanent deadlock: every car moves again or fades out, and traffic keeps flowing', () => {
  for (const [name, xy] of Object.entries(AREAS)) {
    const { view, box, edgeIds } = area(xy);
    const st = createAmbient();
    const last = new Map(); let worst = 0;
    const frames = Math.ceil((AMB_QUEUE_STUCK_S + 30) / DT); // longer than the longest legit wait
    for (let f = 0; f < frames; f++) {
      const t = f * DT;
      stepAmbient(st, MAP, ADJ, DT, { box, view, edgeIds, signals: SIG, now: T_RUSH + t * 1000, congestionAt: () => 1, timeScale: TS });
      for (const c of st.cars) {
        const p = ambientPose(MAP, c), l = last.get(c.id);
        if (!l || Math.hypot(p.x - l.x, p.y - l.y) > 0.5) last.set(c.id, { x: p.x, y: p.y, t });
        else worst = Math.max(worst, t - l.t);
      }
    }
    assert.ok(worst <= AMB_QUEUE_STUCK_S + AMB_FADE_OUT_S + 1, `${name}: a car sat still for ${worst.toFixed(1)} s`);
    assert.ok(st.stats.exited > 60, `${name}: cars should flow through and out (${st.stats.exited})`);
    const stopped = st.cars.filter((c) => c.v < 0.3).length;
    assert.ok(stopped < st.cars.length * 0.6, `${name}: ${stopped}/${st.cars.length} stopped looks like gridlock`);
    assert.ok(st.stats.despawnedStuck < st.stats.spawned * 0.2, `${name}: too many stuck fades ${st.stats.despawnedStuck}/${st.stats.spawned}`);
  }
});

test('positions and headings are continuous; nothing pops while panning, zooming or switching to major roads', () => {
  const { view: v0, box: b0, edgeIds: e0 } = area(AREAS.hq);
  const st = createAmbient();
  const prev = new Map();
  let maxJump = 0, maxTurn = 0, pops = 0, popInfo = null;
  for (let f = 0; f < 2400; f++) {
    // phase 1: still; phase 2: pan east; phase 3: zoomed out + major-roads mode; phase 4: zoom back in
    let view = v0, box = b0, edgeIds = e0;
    if (f >= 600 && f < 1200) { const dx = (f - 600) * 0.8; view = { ...v0, minX: v0.minX + dx, maxX: v0.maxX + dx }; box = viewBox(view, VIEW_MARGIN_M / 0.7); edgeIds = MAP.edges.map((_, i) => i).filter((i) => edgeInBox(MAP, i, box)); }
    else if (f >= 1200 && f < 1800) { const a = area(AREAS.hq, 700, 1400); view = a.view; box = viewBox(view, VIEW_MARGIN_M / 0.3); edgeIds = MAP.edges.map((_, i) => i).filter((i) => edgeInBox(MAP, i, box) && rank(MAP.edges[i]) >= 5); }
    if (f % 30 === 0 && f >= 600 && f < 1200) {} // edge list recomputed every frame above (viewport rebuild)
    stepAmbient(st, MAP, ADJ, DT, { box, view, edgeIds, signals: SIG, now: T_RUSH + f * DT * 1000, congestionAt: (ei) => (rank(MAP.edges[ei]) >= 4 ? 1 : 0), timeScale: TS });
    const now = new Map(st.cars.map((c) => [c.id, c]));
    for (const [id, p] of prev) if (!now.has(id) && pointInBox(p, view) && p.alpha > DT / 0.4 + 1e-3) { pops++; popInfo ||= { f, id, alpha: p.alpha }; }
    prev.clear();
    for (const c of st.cars) {
      assert.equal(canonicalEdge(MAP, c.edge), c.edge, 'cars only use one copy of duplicated map edges');
      const p = ambientPose(MAP, c), q = c._last;
      if (q) {
        maxJump = Math.max(maxJump, Math.hypot(p.x - q.x, p.y - q.y));
        maxTurn = Math.max(maxTurn, Math.abs(wrap(p.ang - q.ang)));
      }
      c._last = { x: p.x, y: p.y, ang: p.ang };
      prev.set(c.id, { x: p.x, y: p.y, alpha: c.alpha ?? 1 });
    }
  }
  assert.ok(maxJump <= AMB_MAX_SPEED * TS * DT + 0.6, `max per-frame jump ${maxJump.toFixed(2)} m`);
  assert.ok(maxTurn <= AMB_TURN_RATE * TS * DT + 0.02, `max per-frame heading change ${maxTurn.toFixed(3)} rad`);
  assert.equal(pops, 0, `visible cars vanished without fading: ${JSON.stringify(popInfo)}`);
});

test('light traffic off-peak, heavier in rush hour; grade-separated roads do not collide', () => {
  // ≈ a 400 px phone at zoom 1.2 over downtown
  const [x, y] = AREAS.downtown, view = { minX: x - 167, maxX: x + 167, minY: y - 342, maxY: y + 342 };
  const box = viewBox(view, VIEW_MARGIN_M / 1.2), edgeIds = MAP.edges.map((_, i) => i).filter((i) => edgeInBox(MAP, i, box));
  const count = (lvl) => { const st = createAmbient(); for (let f = 0; f < 300; f++) stepAmbient(st, MAP, ADJ, DT, { box, view, edgeIds, signals: SIG, now: T_RUSH + f * 33, congestionAt: () => lvl, timeScale: TS }); return st.cars.filter((c) => pointInBox(ambientPose(MAP, c), view)).length; };
  const off = count(0), rush = count(1);
  assert.ok(rush > off, `rush ${rush} > off-peak ${off} (cars on screen)`);
  assert.ok(off <= 40, `off-peak downtown should be light (${off} on screen)`);
  // the I-190 flies over streets without an intersection: those cars never block each other
  assert.equal(edgesCanTouch(MAP, 2552, 1949), false);
  assert.equal(edgesCanTouch(MAP, 39555, 39556), true); // consecutive NY 198 edges do
});
