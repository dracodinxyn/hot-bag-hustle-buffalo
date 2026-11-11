/**
 * Ambient traffic (R8.1 / 0.7.1). Visual only: never feeds ETA, routing or money.
 *
 * What keeps it clean:
 *  - Lane-based IDM car-following along a short planned route (next few edges), so leaders
 *    are seen across short OSM edges.
 *  - Junction boxes: every real intersection (3+ neighbours, or a signal) has a box radius
 *    from the widest road touching it. A car must claim the box before its front crosses the
 *    box edge. Claims are only shared by compatible movements: the same approach, or opposite
 *    approaches that are both going straight or turning right. Claims need a green light,
 *    priority over smaller roads, and room on the exit ("don't block the box"). Closely spaced
 *    junctions (dual carriageways, roundabouts) are claimed together, atomically.
 *  - A geometric safety net: every pose change (moving, lane change, corner smoothing, heading
 *    turn) is checked against every other car body nearby (oriented boxes) and refused if it
 *    would create a new overlap. Two bodies never overlap, in or out of lanes or junctions.
 *  - Liveness: a car that makes no progress fades out and despawns (20 s when blocked by
 *    traffic it cannot resolve, 90 s when legitimately queued at a light). Spawns only go into
 *    free space, outside the view, clear of junction boxes. Density is capped and lighter.
 *  - Continuity: positions only change by integrated motion, plus a decaying corner correction.
 *    Headings turn at a bounded rate. Cars whose edge leaves the simulated set while still
 *    visible fade out in place instead of vanishing.
 *
 * Units: map metres, seconds. `timeScale` = the fleet's driving clock (2×, turbo). Signals,
 * crashes and despawn timers use the wall clock.
 */
import { hashSeed } from './comedy.mjs';
import { signalState, edgeAxis } from './signals.mjs';
import { edgeLanes, lanesFor, laneOffset, rightNormal, speedLimit, rank, isFreeway, isRamp, roadWidth } from './roads.mjs';
import { shiftedEnds } from './highway.mjs';
import { carDims } from './car-sprites.mjs';
import { ambientCrashRoll, crashAllowed, recordCrash, crashLine, CRASH_HOLD_MS, RUBBERNECK_M, RUBBERNECK_MUL } from './collisions.mjs';
import { inFlipsQuietZone, edgeTouchesFlipsQuiet } from './flips-corner.mjs';

export const AMB_MAX_SPEED = 32;                 // hard cap on per-frame motion (m/s before timeScale)
export const AMB_V_CAP = 24;                     // longitudinal speed cap (≈54 mph)
export const AMB_SPACING = Object.freeze([210, 95, 48]); // seed spacing per lane by congestion level (lighter)
export const AMB_CONG_MUL = Object.freeze([1, 0.8, 0.55]);
export const AMB_FADE_S = 1.0;                   // fade-in
export const AMB_FADE_OUT_S = 1.2;               // fade-out on despawn
export const AMB_S0 = 2.5;                       // IDM jam gap (bumper to bumper)
export const AMB_T = 1.2;                        // IDM time headway (s)
export const AMB_A = 1.6, AMB_B = 2.6;           // IDM accel / comfortable decel
export const AMB_GAP_M = AMB_S0;
export const AMB_STOP_M = 6;                     // minimum stop-line setback from a junction centre
export const AMB_CAP = 150;
export const AMB_STUCK_S = 20;                   // no progress while blocked by traffic → fade out
export const AMB_QUEUE_STUCK_S = 90;             // no progress while legitimately queued (red light) → fade out
export const VIEW_MARGIN_M = 120;
export const AMB_SCALE = 0.5;                    // sprite scale (≈ real car size against 2× lanes)
export const AMB_TURN_RATE = 3.2;                // max heading change, rad per physics second
export const AMB_PALETTE = Object.freeze(['#c8102e', '#1f4fd1', '#e9e4d8', '#2b2b2b', '#7a8a99', '#3f7d4e', '#d9a21b', '#6b3fa0', '#9b5a2c', '#b8c2cc']);
export const AMB_KINDS = Object.freeze(['sedan', 'hatch', 'sedan', 'van', 'pickup', 'hatch', 'sedan', 'bus']);
const BODY_L = 0.96, BODY_W = 0.9;              // collision body vs sprite (mirrors/bumper overhang excluded)
const CRASH_GRACE_MS = 30000;
const CORNER_FIX_MPS = 4.5;
const YIELD_LOOK_M = 40, YIELD_LOOK_FREEWAY_M = 70, YIELD_PATIENCE_S = 6, LC_T = 1.4;
const PLAN_AHEAD_M = 90, PLAN_MAX = 8, CLAIM_LOOK_M = 14, GRID = 24;

const rnd = (...k) => hashSeed(...k) / 4294967296;
const dimsOf = (kind) => carDims(kind, AMB_SCALE);
const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

export function edgeLen(map, ei) {
  const e = map.edges[ei];
  if (!e) return 0;
  if (Number.isFinite(e.l) && e.l > 0) return e.l;
  const a = map.nodes[e.a], b = map.nodes[e.b];
  return Math.hypot(b.x - a.x, b.y - a.y) || 1;
}
const endNode = (map, ei, dir) => { const e = map.edges[ei]; return dir === 1 ? e.b : e.a; };
const startNode = (map, ei, dir) => { const e = map.edges[ei]; return dir === 1 ? e.a : e.b; };
const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
function headingOf(map, ei, dir) {
  const e = map.edges[ei], A = map.nodes[dir === 1 ? e.a : e.b], B = map.nodes[dir === 1 ? e.b : e.a];
  return Math.atan2(B.y - A.y, B.x - A.x);
}

// ---------- junction metadata (per map, computed once)
const NODE_INFO = new WeakMap();
function nodeInfo(map) {
  let I = NODE_INFO.get(map);
  if (I) return I;
  const n = map.nodes.length, R = new Float32Array(n), nb = new Map();
  map.edges.forEach((e) => {
    const w = roadWidth(e) / 2 + 1.5;
    if (w > R[e.a]) R[e.a] = w; if (w > R[e.b]) R[e.b] = w;
    for (const [p, q] of [[e.a, e.b], [e.b, e.a]]) { let s = nb.get(p); if (!s) nb.set(p, (s = new Set())); s.add(q); }
  });
  const deg = new Uint8Array(n);
  for (const [p, s] of nb) deg[p] = Math.min(255, s.size);
  // the pack has ~11k duplicated edges (same two nodes, from overlapping tiles): traffic uses one copy
  const canon = new Int32Array(map.edges.length), firstOf = new Map();
  map.edges.forEach((e, i) => { const k = Math.min(e.a, e.b) * 1048576 + Math.max(e.a, e.b); const f = firstOf.get(k); if (f == null) { firstOf.set(k, i); canon[i] = i; } else canon[i] = f; });
  // dual carriageways drawn so close that their inner (median) lanes overlap: ambient cars skip the
  // inner lane there, otherwise opposite-direction cars visibly clip through each other
  const sq = new Uint8Array(map.edges.length), SG = 60, sg = new Map();
  const oneDir = (e) => { const l = edgeLanes(e); return l.f && !l.b ? 1 : l.b && !l.f ? -1 : 0; };
  map.edges.forEach((e, i) => {
    if (canon[i] !== i || !oneDir(e)) return;
    const A = map.nodes[e.a], B = map.nodes[e.b];
    const k = Math.floor((A.x + B.x) / 2 / SG) * 100003 + Math.floor((A.y + B.y) / 2 / SG);
    let l = sg.get(k); if (!l) sg.set(k, (l = [])); l.push(i);
  });
  const segD = (p, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, q = dx * dx + dy * dy || 1; const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / q)); return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy); };
  map.edges.forEach((e, i) => {
    const d1 = canon[i] === i ? oneDir(e) : 0; if (!d1 || lanesFor(e, d1) < 2) return;
    const A = map.nodes[e.a], B = map.nodes[e.b], h1 = Math.atan2((B.y - A.y) * d1, (B.x - A.x) * d1);
    const M = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 }, gx = Math.floor(M.x / SG), gy = Math.floor(M.y / SG);
    for (let u = -2; u <= 2 && !sq[i]; u++) for (let v = -2; v <= 2 && !sq[i]; v++) for (const j of sg.get((gx + u) * 100003 + (gy + v)) || []) {
      if (j === i) continue; const f = map.edges[j], d2 = oneDir(f);
      const C = map.nodes[f.a], D = map.nodes[f.b], h2 = Math.atan2((D.y - C.y) * d2, (D.x - C.x) * d2);
      if (Math.abs(wrap(h1 - h2)) < 2.6) continue;
      const [sA, sB] = shiftedEnds(map, e), [sC, sD] = shiftedEnds(map, f);
      const sM = { x: (sA.x + sB.x) / 2, y: (sA.y + sB.y) / 2 };
      const need = (roadWidth(e) + roadWidth(f)) / 2 - 2;
      if (Math.min(segD(sM, sC, sD), segD(sA, sC, sD), segD(sB, sC, sD)) < need && segD(sM, sC, sD) < need + 6) { sq[i] = 1; break; }
    }
  });
  I = { R, deg, canon, sq };
  NODE_INFO.set(map, I);
  return I;
}
/** Lowest lane ambient cars use on (edge, dir): 1 on squeezed dual carriageways, else 0. */
function loLane(map, ei, dir) { const I = nodeInfo(map); return I.sq[ei] && lanesFor(map.edges[ei], dir) >= 2 ? 1 : 0; }
const isJunction = (I, signals, n) => I.deg[n] >= 3 || !!signals?.set?.has(n);
const boxR = (I, n) => Math.min(20, Math.max(AMB_STOP_M, I.R[n]));

// ---------- poses and bodies
function lateralOf(map, c) {
  const target = laneOffset(map.edges[c.edge], c.dir, c.lane);
  return c.lc ? c.lc.from + (target - c.lc.from) * ease(c.lc.t) : target;
}
function rawPose(map, c) {
  const e = map.edges[c.edge];
  const A = map.nodes[c.dir === 1 ? e.a : e.b], B = map.nodes[c.dir === 1 ? e.b : e.a];
  const t = Math.max(0, Math.min(1, c.s / edgeLen(map, c.edge)));
  const n = rightNormal(A.x, A.y, B.x, B.y), lat = lateralOf(map, c);
  return { x: A.x + (B.x - A.x) * t + n.x * lat, y: A.y + (B.y - A.y) * t + n.y * lat, ang: Math.atan2(B.y - A.y, B.x - A.x) };
}
/** Drawn pose = lane pose + decaying corner correction, with the rate-limited heading. */
export function ambientPose(map, car) {
  const p = rawPose(map, car);
  const b = car.blend;
  if (b && b.t < 1) { const k = 1 - ease(b.t); p.x += b.dx * k; p.y += b.dy * k; }
  if (Number.isFinite(car.hd)) p.ang = car.hd;
  return p;
}
/** Collision body (oriented box) for a car at pose p. */
export function carBody(p, len, wid) {
  return { x: p.x, y: p.y, ux: Math.cos(p.ang), uy: Math.sin(p.ang), hl: (len * BODY_L) / 2, hw: (wid * BODY_W) / 2 };
}
/** Separating-axis test for two oriented boxes. */
export function bodiesOverlap(a, b, pad = 0) {
  const dx = b.x - a.x, dy = b.y - a.y;
  if (dx * dx + dy * dy > (a.hl + a.hw + b.hl + b.hw + pad) ** 2) return false;
  for (const [ax, ay] of [[a.ux, a.uy], [-a.uy, a.ux], [b.ux, b.uy], [-b.uy, b.ux]]) {
    const ra = a.hl * Math.abs(a.ux * ax + a.uy * ay) + a.hw * Math.abs(-a.uy * ax + a.ux * ay);
    const rb = b.hl * Math.abs(b.ux * ax + b.uy * ay) + b.hw * Math.abs(-b.uy * ax + b.ux * ay);
    if (Math.abs(dx * ax + dy * ay) > ra + rb + pad) return false;
  }
  return true;
}
export function viewBox(view, margin = VIEW_MARGIN_M) {
  return { minX: view.minX - margin, minY: view.minY - margin, maxX: view.maxX + margin, maxY: view.maxY + margin };
}
/** Vertical layer of an edge: bridges up, tunnels down, motorways sit on their own grade. */
function gradeOf(e) {
  const ly = Math.max(1, Math.abs(+e.ly || 1));
  if (e.tn) return -ly;
  if (e.br) return ly;
  return e.hw === 'motorway' ? 0.5 : 0;
}
/**
 * Can cars on edges ea and eb physically touch? Same or connected edges always can; otherwise only
 * if they are on the same grade (a car on the I-190 does not hit the street it flies over).
 * Ground-level ramps can touch anything (they are where grades meet).
 */
export function edgesCanTouch(map, ea, eb) {
  if (ea === eb) return true;
  const a = map.edges[ea], b = map.edges[eb];
  if (!a || !b) return true;
  if (a.a === b.a || a.a === b.b || a.b === b.a || a.b === b.b) return true;
  const ga = gradeOf(a), gb = gradeOf(b);
  if (ga === gb) return true;
  return (ga === 0 && isRamp(a)) || (gb === 0 && isRamp(b));
}
/** Draw layer for an ambient car (bridges on top, tunnels under). */
export function carGrade(map, c) { const e = map.edges[c.edge]; return e ? gradeOf(e) : 0; }
/** Two cars that met while on different grades and still overlap (e.g. a ramp leaving under a bridge). */
export function ghostPair(a, b) { return !!(a.ghost?.has(b.id) || b.ghost?.has(a.id)); }
/** Traffic's copy of an edge (the pack repeats some edges; cars only use the first copy). */
export function canonicalEdge(map, ei) { return nodeInfo(map).canon[ei] ?? ei; }
export function edgeInBox(map, ei, b) {
  const e = map.edges[ei]; if (!e) return false;
  const A = map.nodes[e.a], B = map.nodes[e.b];
  return !(Math.max(A.x, B.x) < b.minX || Math.min(A.x, B.x) > b.maxX || Math.max(A.y, B.y) < b.minY || Math.min(A.y, B.y) > b.maxY);
}
export function pointInBox(p, b) { return p.x >= b.minX && p.x <= b.maxX && p.y >= b.minY && p.y <= b.maxY; }
export function createAmbient() { return { cars: [], seeded: new Map(), nid: 1, tick: 0, crash: { last: -Infinity, times: [] }, popups: [], locks: new Map(), stats: { spawned: 0, despawnedStuck: 0, exited: 0 } }; }

function dirsOf(e) { const l = edgeLanes(e); const out = []; if (l.f) out.push(1); if (l.b) out.push(-1); return out; }

/** Deterministic seed of an edge's cars for wall minute m (one-ways, lanes, clear of junction boxes). */
export function seedEdge(map, ei, minute, level, signals = null) {
  const e = map.edges[ei], L = edgeLen(map, ei), out = [], I = nodeInfo(map);
  const spacing = AMB_SPACING[level] * (isFreeway(e) ? 1.5 : 1) * (rank(e) <= 2 ? 1.6 : 1);
  for (const dir of dirsOf(e)) {
    const n = lanesFor(e, dir);
    const a = startNode(map, ei, dir), b = endNode(map, ei, dir);
    const lo = (isJunction(I, signals, a) ? boxR(I, a) : 0) + 4, hi = L - (isJunction(I, signals, b) ? boxR(I, b) : 0) - 4;
    if (hi - lo < 6) continue;
    for (let lane = loLane(map, ei, dir); lane < n; lane++) {
      const cnt = Math.floor((hi - lo) / spacing + rnd('n', ei, dir, lane, minute));
      for (let k = 0; k < cnt; k++) {
        const kind = AMB_KINDS[hashSeed('k', ei, dir, lane, k) % AMB_KINDS.length];
        const [len, wid] = dimsOf(kind);
        const s = lo + ((k + 0.25 + rnd('s', ei, dir, lane, minute, k) * 0.5) / Math.max(1, cnt)) * (hi - lo);
        out.push({ edge: ei, dir, lane, s, kind, len, wid, color: AMB_PALETTE[hashSeed('c', ei, dir, lane, k) % AMB_PALETTE.length], temper: 0.88 + rnd('t', ei, dir, lane, k) * 0.24 });
      }
    }
  }
  out.sort((a, b) => (a.dir - b.dir) || (a.lane - b.lane) || (b.s - a.s));
  const kept = [];
  for (const c of out) {
    const prev = kept[kept.length - 1];
    if (prev && prev.dir === c.dir && prev.lane === c.lane && prev.s - c.s < (prev.len + c.len) / 2 + AMB_S0 + 4) continue;
    kept.push(c);
  }
  return kept;
}

/** Pick the edge after (ei, dir) at its end node (deterministic per car + hop). */
export function chooseNext(map, adj, c, inBox, salt = 0, from = c) {
  const I = nodeInfo(map);
  const node = endNode(map, from.edge, from.dir);
  const hIn = headingOf(map, from.edge, from.dir);
  const opts = [];
  const junction = I.deg[node] >= 3;
  for (const o of adj[node] || []) {
    if (o.i === from.edge || !inBox.has(o.i) || I.canon[o.i] !== o.i) continue;
    const dir = o.rev ? -1 : 1;
    if (lanesFor(map.edges[o.i], dir) <= 0) continue; // one-way compliance
    const d = wrap(headingOf(map, o.i, dir) - hIn);
    if (Math.abs(d) > 2.6) continue; // no U-turns
    const turn = !junction || Math.abs(d) < 0.55 ? 0 : d > 0 ? 1 : -1; // y-down: +angle = right turn
    const cur = map.edges[from.edge], nx = map.edges[o.i];
    let w = turn === 0 ? 6 : turn === 1 ? 2 : 1.5;
    if (isFreeway(cur) && isFreeway(nx)) w = 14;
    if (isFreeway(cur) && isRamp(nx)) w = 1.2;
    if (rank(nx) === rank(cur)) w *= 1.4;
    if (rank(nx) <= 1 && rank(cur) > 1) w *= 0.3; // rarely dive into service alleys
    opts.push({ edge: o.i, dir, turn, bend: d, w });
  }
  if (!opts.length) return null;
  const tot = opts.reduce((s, o) => s + o.w, 0);
  let x = rnd('turn', c.id, node, from.hop ?? (c.hops || 0), salt) * tot;
  for (const o of opts) { if ((x -= o.w) < 0) return o; }
  return opts[opts.length - 1];
}

function entryLaneFor(map, fromEdge, fromDir, fromLane, nx) {
  const n2 = lanesFor(map.edges[nx.edge], nx.dir), lo = loLane(map, nx.edge, nx.dir);
  if (n2 <= 1) return 0;
  if (nx.turn > 0) return n2 - 1;
  if (nx.turn < 0) return lo;
  const n1 = lanesFor(map.edges[fromEdge], fromDir);
  return Math.max(lo, Math.min(n2 - 1, Math.round((fromLane / Math.max(1, n1 - 1)) * (n2 - 1)) || 0));
}

function idmAccel(v, v0, gap, vLead) {
  const sStar = AMB_S0 + Math.max(0, v * AMB_T + (v * (v - vLead)) / (2 * Math.sqrt(AMB_A * AMB_B)));
  const free = 1 - Math.pow(Math.max(0, v) / Math.max(0.1, v0), 4);
  const g = Math.max(0.1, gap);
  return AMB_A * (free - (sStar / g) * (sStar / g));
}

// keep the plan (upcoming edges) valid and long enough
function refreshPlan(map, adj, c, inBox) {
  if (!Array.isArray(c.plan)) c.plan = [];
  let cut = c.plan.findIndex((p) => !inBox.has(p.edge));
  if (cut >= 0) c.plan.length = cut;
  if (c.out) { c.plan.length = 0; return; }
  let ahead = edgeLen(map, c.edge) - c.s;
  for (const p of c.plan) ahead += edgeLen(map, p.edge);
  let hop = (c.hops || 0) + c.plan.length;
  c.planEnded = false;
  while (c.plan.length < PLAN_MAX && ahead < PLAN_AHEAD_M) {
    const last = c.plan[c.plan.length - 1] || { edge: c.edge, dir: c.dir };
    const nx = chooseNext(map, adj, c, inBox, 0, { edge: last.edge, dir: last.dir, hop });
    if (!nx) { c.planEnded = true; return; }
    c.plan.push({ edge: nx.edge, dir: nx.dir, turn: nx.turn, bend: nx.bend });
    ahead += edgeLen(map, nx.edge); hop++;
  }
}

/**
 * Advance the simulation by dt wall seconds.
 * opts: { box, view, edgeIds, congestionAt(ei)→0..2, signals, now (wall ms), clear, cap,
 *         timeScale, obstacles: [{edge, dir, s, len, v, x?, y?, ang?, wid?}] (fleet cars) }
 */
export function stepAmbient(state, map, adj, dt, opts) {
  const { box, view = box, edgeIds = [], congestionAt = () => 0, signals = null, now = 0, clear = false, cap = AMB_CAP, timeScale = 1, obstacles = [] } = opts;
  state.crash ||= { last: -Infinity, times: [] }; state.popups ||= []; state.locks ||= new Map(); state.stats ||= { spawned: 0, despawnedStuck: 0, exited: 0 };
  const I = nodeInfo(map);
  const dtw = Math.max(0, Math.min(dt || 0, 0.25));
  const h = dtw * timeScale;
  const inBox = new Set();
  for (const ei of edgeIds) if (I.canon[ei] === ei) inBox.add(ei);
  const simIds = [...inBox];
  const minute = Math.floor(now / 60000);
  state.tick = (state.tick || 0) + 1;
  for (const ei of [...state.seeded.keys()]) if (!inBox.has(ei)) state.seeded.delete(ei);
  state.popups = state.popups.filter((p) => p.until > now);
  if (clear) { state.cars.length = 0; state.seeded.clear(); state.locks.clear(); return state; }
  const level = (ei) => Math.max(0, Math.min(2, congestionAt(ei) | 0));
  const removeCar = (c) => { for (const l of c.locks || []) releaseLock(state, l.n, c.id); c.locks = []; c.dead = true; };

  // ---- cull: off-box & invisible → drop; off-box but visible → fade out in place
  for (const c of state.cars) {
    if (!map.edges[c.edge]) { removeCar(c); continue; }
    if (!inBox.has(c.edge)) {
      if (!pointInBox(ambientPose(map, c), viewBox(view, 15))) { removeCar(c); continue; }
      c.out = true;
    }
    if (!Number.isFinite(c.len) || !Number.isFinite(c.wid)) { const [l, w] = dimsOf(c.kind); if (!Number.isFinite(c.len)) c.len = l; c.wid = w; }
    if (!Number.isInteger(c.lane)) c.lane = 0;
    if (!Number.isFinite(c.hd)) c.hd = rawPose(map, c).ang;
  }
  state.cars = state.cars.filter((c) => !c.dead);
  // stale lock holders
  const alive = new Set(state.cars.map((c) => c.id));
  for (const [n, hs] of state.locks) { const k = hs.filter((x) => alive.has(x.id)); if (k.length) state.locks.set(n, k); else state.locks.delete(n); }

  // ---- spatial grid of bodies (cars + fleet obstacles)
  const grid = new Map();
  const gkey = (x, y) => Math.floor(x / GRID) * 100003 + Math.floor(y / GRID);
  const gadd = (o) => { const k = gkey(o.b.x, o.b.y); o.k = k; let l = grid.get(k); if (!l) grid.set(k, (l = [])); l.push(o); };
  const gdel = (o) => { const l = grid.get(o.k); if (l) { const i = l.indexOf(o); if (i >= 0) l.splice(i, 1); } };
  const hits = (b, self, pad = 0, edge = -1) => {
    const gx = Math.floor(b.x / GRID), gy = Math.floor(b.y / GRID);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const l = grid.get((gx + i) * 100003 + (gy + j)); if (!l) continue;
      for (const o of l) if (o.c !== self && bodiesOverlap(b, o.b, pad) && (edge < 0 || edgesCanTouch(map, edge, o.c.edge))) return o;
    }
    return null;
  };
  const bodyOf = (c) => carBody(ambientPose(map, c), c.len, c.wid);
  for (const c of state.cars) { c._g = { c, b: bodyOf(c) }; gadd(c._g); }
  { const byId = new Map(state.cars.map((c) => [c.id, c]));
    for (const c of state.cars) if (c.ghost) { for (const id of c.ghost) { const o = byId.get(id); if (!o || !bodiesOverlap(c._g.b, o._g.b)) c.ghost.delete(id); } if (!c.ghost.size) delete c.ghost; } }
  const fleet = [];
  for (const o0 of obstacles) {
    if (!map.edges[o0.edge]) continue;
    const ce = I.canon[o0.edge] ?? o0.edge, flip = map.edges[ce].a !== map.edges[o0.edge].a;
    const o = ce === o0.edge ? o0 : { ...o0, edge: ce, dir: flip ? -o0.dir : o0.dir, s: flip ? edgeLen(map, ce) - o0.s : o0.s };
    const e = map.edges[o.edge];
    const n = lanesFor(e, o.dir); if (n <= 0) continue;
    let p;
    if (Number.isFinite(o.x)) p = { x: o.x, y: o.y, ang: o.ang ?? headingOf(map, o.edge, o.dir) };
    else p = rawPose(map, { edge: o.edge, dir: o.dir, lane: n - 1, s: o.s });
    const f = { obstacle: true, edge: o.edge, dir: o.dir, lane: n - 1, s: o.s, v: o.v || 0, len: o.len || 16, wid: o.wid || 7 };
    f._g = { c: f, b: carBody(p, f.len / BODY_L, f.wid / BODY_W) }; gadd(f._g); fleet.push(f);
  }
  // fleet cars driving into an ambient car: the ambient car makes way (quick fade)
  for (const f of fleet) for (const c of state.cars) if (!c.out && bodiesOverlap(f._g.b, c._g.b) && edgesCanTouch(map, f.edge, c.edge)) { c.out = true; c.outFast = true; }

  // ---- lane lists
  const lanes = new Map();
  const lkey = (e, d, l) => e * 32 + (d === 1 ? 0 : 16) + l;
  const lpush = (c) => { const k = lkey(c.edge, c.dir, c.lane); let l = lanes.get(k); if (!l) lanes.set(k, (l = [])); l.push(c); };
  const ldel = (c, k) => { const l = lanes.get(k); if (l) { const i = l.indexOf(c); if (i >= 0) l.splice(i, 1); } };
  for (const c of state.cars) lpush(c);
  for (const f of fleet) lpush(f);
  for (const l of lanes.values()) l.sort((a, b) => b.s - a.s);

  // ---- seeding: newly visible edges, nearest the view centre first, only into free space
  let unseeded = state.cars.length < cap ? simIds.filter((ei) => !state.seeded.has(ei)) : [];
  if (unseeded.length > 1) {
    const cx = (view.minX + view.maxX) / 2, cy = (view.minY + view.maxY) / 2;
    const d2 = (ei) => { const e = map.edges[ei], A = map.nodes[e.a], B = map.nodes[e.b]; const x = (A.x + B.x) / 2 - cx, y = (A.y + B.y) / 2 - cy; return x * x + y * y; };
    unseeded = unseeded.map((ei) => [d2(ei), ei]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((p) => p[1]);
  }
  for (const ei of unseeded) {
    if (state.cars.length >= cap) break;
    if (edgeTouchesFlipsQuiet(map, ei)) { state.seeded.set(ei, minute); continue; }
    state.seeded.set(ei, minute);
    for (const s of seedEdge(map, ei, minute, level(ei), signals)) {
      if (state.cars.length >= cap) break;
      const car = { ...s, id: state.nid, hops: 0, v: 0, alpha: 1, plan: [], locks: [] };
      car.v = Math.min(AMB_V_CAP, speedLimit(map.edges[ei], s.dir).mps * AMB_CONG_MUL[level(ei)] * s.temper);
      const p = rawPose(map, car); car.hd = p.ang;
      if (inFlipsQuietZone(map, p.x, p.y, 4)) continue;
      const b = carBody(p, car.len, car.wid);
      if (hits(b, null, 3, ei)) continue;
      state.nid++;
      car.alpha = pointInBox(p, view) ? 0 : 1;
      car._g = { c: car, b }; gadd(car._g);
      state.cars.push(car); lpush(car); state.stats.spawned++;
      const l = lanes.get(lkey(car.edge, car.dir, car.lane)); l.sort((a, b2) => b2.s - a.s);
    }
  }
  for (const c of state.cars) refreshPlan(map, adj, c, inBox);

  // ---- helpers over a car's route
  const segsOf = (c) => {
    const out = [{ edge: c.edge, dir: c.dir, lane: c.lane, start: -c.s, L: edgeLen(map, c.edge) }];
    let at = out[0].start + out[0].L, lane = c.lane, pe = c.edge, pd = c.dir;
    for (const p of c.plan) { lane = entryLaneFor(map, pe, pd, lane, p); const L = edgeLen(map, p.edge); out.push({ edge: p.edge, dir: p.dir, lane, turn: p.turn, bend: p.bend, start: at, L }); at += L; pe = p.edge; pd = p.dir; }
    return out;
  };
  // rear of the first body in a seg's lane after offset `from` (seg-relative s)
  const firstInLane = (seg, fromS, self) => {
    const l = lanes.get(lkey(seg.edge, seg.dir, seg.lane)); if (!l) return null;
    let best = null;
    for (let i = l.length - 1; i >= 0; i--) { const o = l[i]; if (o === self) continue; if (o.s >= fromS - 1e-6 && (!best || o.s < best.s)) best = o; }
    return best;
  };
  const crashes = state.cars.filter((c) => c.crash && c.crash.until > now);

  // junction approach registry (for priority yielding): node → [{c, gap, r}]
  const approaching = new Map();
  for (const c of state.cars) {
    if (c.out || (c.crash && c.crash.until > now)) continue;
    const segs = segsOf(c);
    for (let k = 0; k < segs.length; k++) {
      const n = endNode(map, segs[k].edge, segs[k].dir);
      if (!isJunction(I, signals, n)) continue;
      const gap = segs[k].start + segs[k].L - boxR(I, n) - c.len / 2;
      if (gap < YIELD_LOOK_FREEWAY_M && !(c.locks || []).some((l) => l.n === n)) { let a = approaching.get(n); if (!a) approaching.set(n, (a = [])); a.push({ c, gap, r: rank(map.edges[segs[k].edge]), inE: segs[k].edge, inD: segs[k].dir }); }
      break;
    }
  }

  // conflict zones: two movements may share a box only if their swept paths stay apart
  function compatible(hd, mv) {
    if (hd.id === mv.id) return true;
    if (hd.inE === mv.inE && hd.inD === mv.inD && hd.inL === mv.inL) return true; // platoon in one lane
    return pathGap(hd.path, mv.path) > (hd.wid + mv.wid) / 2 + 1.2;
  }
  function freeAfter(c, segs, k) { // free distance after the end of seg k along the route (to the first rear)
    let acc = 0;
    for (let j = k + 1; j < segs.length && acc < 60; j++) {
      const o = firstInLane(segs[j], 0, c);
      if (o) return acc + o.s - o.len / 2;
      acc += segs[j].L;
    }
    return acc >= 60 ? acc : Infinity; // route ends (leaving the area) before anything blocks it
  }

  // try to claim junction at the end of seg k (and any junction too close behind it). Returns reason or null.
  function claim(c, segs, k, depth = 0) {
    const seg = segs[k], n = endNode(map, seg.edge, seg.dir), R = boxR(I, n);
    const out = segs[k + 1];
    const mv = { id: c.id, n, inE: seg.edge, inD: seg.dir, inL: seg.lane, outE: out?.edge ?? -1, outD: out?.dir ?? 0, turn: out?.turn ?? 0, len: c.len, wid: c.wid, path: movementPath(map, seg, out, R, c.len) };
    const D = seg.start + seg.L;                      // car centre → junction centre
    const lineGap = D - R - 0.3 - c.len / 2;
    if (signals?.set?.has(n)) {
      const st = signalState(n, edgeAxis(map, seg.edge), now).state;
      if (st === 'red' || (st === 'yellow' && lineGap > (c.v * c.v) / (2 * AMB_B) + 1)) return 'red';
    }
    const hs = state.locks.get(n) || [];
    if (!hs.every((x) => compatible(x, mv))) return signals?.set?.has(n) ? 'queue' : 'lock';
    if (!signals?.set?.has(n) && (c.waited || 0) < YIELD_PATIENCE_S) {
      const my = rank(map.edges[seg.edge]);
      const mine = lineGap;
      for (const a of approaching.get(n) || []) {
        if (a.c === c || (a.inE === seg.edge && a.inD === seg.dir)) continue;
        const look = isFreeway(map.edges[a.inE]) ? YIELD_LOOK_FREEWAY_M : YIELD_LOOK_M;
        if (a.gap > look || a.c.v < 0.5 && a.gap > 4) continue;
        if (a.r > my || (a.r === my && (a.gap < mine - 0.5 || (Math.abs(a.gap - mine) <= 0.5 && a.c.id < c.id)))) return 'yield';
      }
      if (out && my <= 2 && rank(map.edges[out.edge]) >= 5 && !c.stopDone) return 'stop';
    }
    // don't block the box: room on the exit for the whole car
    if (out) {
      let free = freeAfter(c, segs, k);
      for (const x of hs) if (x.id !== c.id && x.outE === mv.outE && x.outD === mv.outD) free -= x.len + AMB_S0;
      const need = R + c.len + AMB_S0;
      if (free < need) {
        // a second junction inside the needed room (dual carriageway / roundabout): claim it too
        const n2Seg = segs[k + 1], n2 = endNode(map, n2Seg.edge, n2Seg.dir);
        if (depth < 2 && isJunction(I, signals, n2) && n2Seg.L < need + boxR(I, n2) && !(state.locks.get(n2) || []).some((x) => x.id === c.id)) {
          const r2 = claim(c, segs, k + 1, depth + 1);
          if (r2) return r2;
        } else if (!(depth > 0 && free >= R)) return 'box';
      }
    }
    let hsl = state.locks.get(n); if (!hsl) state.locks.set(n, (hsl = []));
    if (!hsl.some((x) => x.id === c.id)) hsl.push(mv);
    c.locks.push({ n, R, left: D + R + c.len / 2 + 1, entered: false });
    return null;
  }

  // ---- physics (front-to-back per lane so leaders move first)
  const order = [...state.cars].sort((a, b) => (a.edge - b.edge) || (a.dir - b.dir) || (a.lane - b.lane) || (b.s - a.s));
  for (const c of order) {
    if (c.dead) continue;
    c.locks ||= [];
    if (c.crash && c.crash.until > now) { c.v = 0; c.stopped = true; c.braking = true; c.legit = true; c.stuck = 0; c.alpha = Math.min(1, (c.alpha ?? 1) + dtw / AMB_FADE_S); continue; }
    if (c.crash) delete c.crash;
    const e = map.edges[c.edge];
    const segs = segsOf(c);
    const lvl = level(c.edge);
    let v0 = speedLimit(e, c.dir).mps * AMB_CONG_MUL[lvl] * (c.temper || 1);
    // slow for turns and sharp bends ahead
    for (let k = 1; k < segs.length; k++) {
      const dAhead = segs[k].start - c.len / 2;
      if (dAhead > 45) break;
      if (segs[k].turn) v0 = Math.min(v0, 6 + Math.max(0, dAhead) * 0.12);
      else if (Math.abs(segs[k].bend || 0) > 0.7) v0 = Math.min(v0, 9 + Math.max(0, dAhead) * 0.15);
    }
    for (const k of crashes) if (k.edge === c.edge && k !== c && Math.abs(k.s - c.s) < RUBBERNECK_M) v0 *= RUBBERNECK_MUL;
    v0 = Math.min(v0, AMB_V_CAP);
    // leader along the route, in the predicted lane
    let gap = Infinity, vl = 0, why = 'free', leader = null;
    { const l = lanes.get(lkey(c.edge, c.dir, c.lane)); const i = l ? l.indexOf(c) : -1;
      if (i > 0) { leader = l[i - 1]; gap = leader.s - c.s - (leader.len + c.len) / 2; vl = leader.v || 0; why = 'queue'; }
      else for (let k = 1; k < segs.length; k++) { const o = firstInLane(segs[k], 0, c); if (o) { leader = o; gap = segs[k].start + o.s - (o.len + c.len) / 2; vl = o.v || 0; why = 'queue'; break; } if (segs[k].start > 80) break; } }
    // junction claims, in order along the route
    const heldN = new Set(c.locks.map((l) => l.n));
    for (let k = 0; k < segs.length; k++) {
      const n = endNode(map, segs[k].edge, segs[k].dir);
      if (!isJunction(I, signals, n) || heldN.has(n)) continue;
      const R = boxR(I, n), lineGap = segs[k].start + segs[k].L - R - 0.3 - c.len / 2;
      if (lineGap > (c.v * c.v) / (2 * AMB_B) + CLAIM_LOOK_M + c.v * 0.5) break; // not yet
      if (leader && !leader.obstacle && leader.s !== undefined && gap < lineGap) {
        // someone is between us and the line: only proceed behind it if it holds this box
        if (!(leader.locks || []).some((l) => l.n === n)) { break; }
      }
      const r = claim(c, segs, k);
      if (!r) { for (const l of c.locks) heldN.add(l.n); continue; }
      const g = Math.max(0, lineGap);
      if (g < gap) { gap = g; vl = 0; why = r === 'red' || r === 'queue' ? 'red' : r; }
      if (r === 'stop' && c.v < 0.5 && lineGap < 3) c.stopDone = true;
      if ((r === 'yield' || r === 'lock') && c.v < 0.5 && lineGap < 3) c.waited = (c.waited || 0) + dtw;
      break;
    }
    // end of the planned route: stop at the end of the edge (and fade, it's leaving)
    // route really ends (edge of the simulated area / dead end): keep rolling and fade out over the last 35 m
    if (!c.plan.length && c.planEnded && edgeLen(map, c.edge) - c.s < 35) c.exiting = true;
    // IDM
    let a = idmAccel(c.v, Math.max(0.5, v0), gap, vl);
    a = Math.max(-9, Math.min(AMB_A, a));
    let v = Math.max(0, Math.min(AMB_V_CAP, c.v + a * h));
    let move = v * h;
    if (gap < Infinity) move = Math.min(move, Math.max(0, gap - 0.3));
    // ---- commit with the geometric safety net (try full, half, then heading-only)
    const tried = commitMove(c, move, h) || commitMove(c, move * 0.5, h) || commitMove(c, 0, h);
    if (!tried) { v = 0; }
    else if (tried.moved < move - 1e-6) v = Math.min(v, tried.moved / Math.max(1e-6, h));
    c.why = !tried || tried.moved < move - 1e-6 ? 'geom' : why; // diagnostics (cheap)
    c.v = v;
    c.braking = a < -0.4 || v < 0.3;
    c.stopped = v < 0.3;
    c.legit = why === 'red' || (why === 'queue' && leader && (leader.legit || leader.obstacle || (leader.stuck || 0) < AMB_STUCK_S)) || why === 'end';
    const progressed = tried && (tried.moved > 0.02 || (tried.moved > 0 && v > 0.08 && a > 0));
    c.stuck = progressed ? 0 : (c.stuck || 0) + dtw;
    // unexplained stall time: waiting at a red / behind a legit queue is free, waiting on a junction
    // claim counts half (cycles there are rare but possible), anything else counts in full
    const wait = why === 'lock' || why === 'box' || why === 'yield' || why === 'stop';
    c.badStuck = progressed ? 0 : (c.badStuck || 0) + (c.legit ? 0 : wait ? dtw * 0.5 : dtw);
    if (progressed) c.waited = why === 'yield' || why === 'lock' ? c.waited : 0;
    // give up a claim we cannot use (not yet inside the box) so cross traffic is not held hostage
    if (c.stuck > 4) for (const l of [...c.locks]) if (!l.entered) { releaseLock(state, l.n, c.id); c.locks.splice(c.locks.indexOf(l), 1); }
    if (!c.out && (c.stuck > AMB_QUEUE_STUCK_S || c.badStuck > AMB_STUCK_S)) { c.out = true; state.stats.despawnedStuck++; const w = (state.stats.why ||= {}); w[c.why] = (w[c.why] || 0) + 1; }
    // alpha
    if (c.out) c.alpha = Math.max(0, (c.alpha ?? 1) - dtw / (c.outFast ? 0.4 : AMB_FADE_OUT_S));
    else if (c.exiting) c.alpha = Math.max(0, Math.min(c.alpha ?? 1, (edgeLen(map, c.edge) - c.s) / 35));
    else c.alpha = Math.min(1, (c.alpha ?? 1) + dtw / AMB_FADE_S);
  }

  function commitMove(c, move, hh) {
    // build candidate
    const cand = { edge: c.edge, dir: c.dir, lane: c.lane, s: c.s + move, lc: c.lc ? { ...c.lc } : null, blend: c.blend ? { ...c.blend } : null, hd: c.hd, plan: c.plan, hops: c.hops || 0, pk: 0 };
    if (cand.lc && move > 0) { cand.lc.t += hh / LC_T; if (cand.lc.t >= 1) cand.lc = null; }
    if (cand.blend) { cand.blend.t += (hh * CORNER_FIX_MPS) / Math.max(0.5, cand.blend.d); if (cand.blend.t >= 1) cand.blend = null; }
    let guard = 0;
    while (cand.s > edgeLen(map, cand.edge) && guard++ < 12) {
      const nx = cand.plan[cand.pk];
      if (!nx) { cand.s = edgeLen(map, cand.edge); break; }
      const before = ambientPose(map, { ...cand, hd: undefined });
      const lane = entryLaneFor(map, cand.edge, cand.dir, cand.lane, nx);
      cand.s -= edgeLen(map, cand.edge);
      cand.edge = nx.edge; cand.dir = nx.dir; cand.lane = lane; cand.lc = null; cand.pk++; cand.hops++;
      const after = rawPose(map, cand);
      const dx = before.x - after.x, dy = before.y - after.y, d = Math.hypot(dx, dy);
      cand.blend = d > 0.05 ? { dx, dy, t: 0, d } : null;
    }
    const target = rawPose(map, cand).ang;
    const dA = wrap(target - c.hd), maxA = AMB_TURN_RATE * Math.max(hh, 1e-3);
    cand.hd = wrap(c.hd + Math.max(-maxA, Math.min(maxA, dA)));
    const p = ambientPose(map, cand);
    const b = carBody(p, c.len, c.wid);
    // refuse only NEW overlaps (allows separating from a pre-existing contact)
    const gx = Math.floor(b.x / GRID), gy = Math.floor(b.y / GRID);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const l = grid.get((gx + i) * 100003 + (gy + j)); if (!l) continue;
      for (const o of l) {
        if (o.c === c || !bodiesOverlap(b, o.b) || !edgesCanTouch(map, cand.edge, o.c.edge) || ghostPair(c, o.c)) continue;
        if (bodiesOverlap(c._g.b, o.b)) {
          // already overlapping: fine if we were on different grades (passing under/over); keep that
          // exemption until the two are clear, otherwise this move is separating a stale contact
          if (!edgesCanTouch(map, c.edge, o.c.edge) && !o.c.obstacle) (c.ghost ||= new Set()).add(o.c.id);
          continue;
        }
        c.blockedBy = o.c.obstacle ? -1 : o.c.id; return null;
      }
    }
    // commit
    const oldKey = lkey(c.edge, c.dir, c.lane);
    const edgeChanged = cand.edge !== c.edge || cand.lane !== c.lane || cand.dir !== c.dir;
    c.edge = cand.edge; c.dir = cand.dir; c.lane = cand.lane; c.s = cand.s; c.lc = cand.lc; c.blend = cand.blend; c.hd = cand.hd; c.hops = cand.hops;
    if (cand.pk) { c.plan = c.plan.slice(cand.pk); c.stopDone = false; c.waited = 0; c.exiting = false; }
    if (!c.lc) delete c.lc; if (!c.blend) delete c.blend;
    if (edgeChanged) { ldel(c, oldKey); const k = lkey(c.edge, c.dir, c.lane); let l = lanes.get(k); if (!l) lanes.set(k, (l = [])); l.push(c); l.sort((x, y) => y.s - x.s); }
    gdel(c._g); c._g.b = b; gadd(c._g);
    for (const l of [...c.locks]) {
      l.left -= move;
      if (l.left <= 2 * l.R + c.len + 1.3) l.entered = true; // front has crossed the box edge
      if (l.left <= 0) { releaseLock(state, l.n, c.id); c.locks.splice(c.locks.indexOf(l), 1); }
    }
    return { moved: move };
  }

  // ---- mutual geometric standoff (two cars each blocking the other): the newer one gives way (fades)
  { const byId = new Map(state.cars.map((c) => [c.id, c]));
    for (const c of state.cars) {
      if (c.out || c.why !== 'geom' || (c.stuck || 0) < 3) continue;
      const o = byId.get(c.blockedBy);
      if (o && !o.out && o.why === 'geom' && o.blockedBy === c.id && (o.stuck || 0) >= 3) { const loser = c.id > o.id ? c : o; loser.out = true; loser.outFast = true; state.stats.despawnedStuck++; const w = (state.stats.why ||= {}); w.standoff = (w.standoff || 0) + 1; }
    } }
  // ---- lane changes (MOBIL-lite) about once a second per car, never near/inside a junction box
  for (const c of state.cars) {
    if (c.dead || c.out || c.lc || c.blend || (c.crash && c.crash.until > now) || ((state.tick + c.id) % 30) !== 0) continue;
    const e = map.edges[c.edge], n = lanesFor(e, c.dir), L = edgeLen(map, c.edge);
    if (n < 2) continue;
    const endN = endNode(map, c.edge, c.dir), stN = startNode(map, c.edge, c.dir);
    const endR = isJunction(I, signals, endN) ? boxR(I, endN) : 0, stR = isJunction(I, signals, stN) ? boxR(I, stN) : 0;
    if (L - c.s - c.len / 2 < endR + 12 || c.s - c.len / 2 < stR + 2 || c.locks.length) continue;
    let want = null;
    const nx = c.plan[0];
    const lo = loLane(map, c.edge, c.dir);
    if (nx && L - c.s < 90 && nx.turn) want = nx.turn > 0 ? n - 1 : lo;
    else if (isRamp(e) || (nx && isRamp(map.edges[nx.edge]) && !isRamp(e))) want = n - 1;
    const laneList = (lane) => lanes.get(lkey(c.edge, c.dir, lane)) || [];
    const gapIn = (lane) => {
      let ahead = Infinity, behind = Infinity, vb = 0;
      for (const o of laneList(lane)) { const d = o.s - c.s; if (d > 0) ahead = Math.min(ahead, d - (o.len + c.len) / 2); else if (-d - (o.len + c.len) / 2 < behind) { behind = -d - (o.len + c.len) / 2; vb = o.v || 0; } }
      return { ahead, behind, vb };
    };
    const cur = gapIn(c.lane);
    const cands = want != null ? [want > c.lane ? c.lane + 1 : want < c.lane ? c.lane - 1 : null] : [c.lane - 1, c.lane + 1];
    for (const t of cands) {
      if (t == null || t < lo || t >= n || t === c.lane) continue;
      const g = gapIn(t);
      const safe = g.behind > AMB_S0 + 3 + Math.max(0, g.vb - c.v) * 1.5 + c.v * 0.6 && g.ahead > AMB_S0 + 3 + c.v * 0.6;
      const gain = want != null || (cur.ahead < 25 && g.ahead > cur.ahead + 20);
      if (safe && gain) {
        const from = lateralOf(map, c);
        ldel(c, lkey(c.edge, c.dir, c.lane)); c.lane = t; c.lc = { from, t: 0 };
        const l = laneList(t); l.push(c); l.sort((x, y) => y.s - x.s); lanes.set(lkey(c.edge, c.dir, t), l);
        break;
      }
    }
  }

  // ---- remove faded / finished cars
  for (const c of state.cars) {
    if (c.dead) continue;
    const L = edgeLen(map, c.edge);
    if ((c.out && c.alpha <= 0) || (c.exiting && !c.plan.length && (c.alpha <= 0.01 || c.s >= L - 0.6))) { if (!c.out) state.stats.exited++; removeCar(c); gdel(c._g); }
  }
  state.cars = state.cars.filter((c) => !c.dead);

  // ---- rare fender-benders (deterministic per pair + 20 s window, capped)
  if (state.bornAt == null) state.bornAt = now;
  if (now - state.bornAt >= CRASH_GRACE_MS && crashAllowed(state, now)) {
    outer: for (const [k, l] of [...lanes.entries()].sort((a, b) => a[0] - b[0])) {
      for (let i = 1; i < l.length; i++) {
        const lead = l[i - 1], f = l[i];
        if (lead.obstacle || f.obstacle || f.crash || lead.crash || f.dead || lead.dead || f.out || lead.out) continue;
        if (f.edge !== lead.edge || f.dir !== lead.dir || f.lane !== lead.lane) continue;
        const gap = lead.s - f.s - (lead.len + f.len) / 2;
        if (gap > 4 + f.v * 0.8 || f.v < 1.5 || !pointInBox(rawPose(map, f), view)) continue;
        if (!ambientCrashRoll(f.edge, f.dir, f.lane, f.id, lead.id, now)) continue;
        const pf = rawPose(map, f), pl = rawPose(map, lead);
        if (inFlipsQuietZone(map, pf.x, pf.y, 10) || inFlipsQuietZone(map, pl.x, pl.y, 10)) continue;
        const until = now + CRASH_HOLD_MS;
        f.crash = { until, at: now, role: 'rear' }; lead.crash = { until, at: now, role: 'front' };
        f.v = 0; lead.v = 0;
        recordCrash(state, now);
        const p = rawPose(map, f);
        state.popups.push({ x: p.x, y: p.y, text: crashLine(hashSeed('crash-line', f.id, lead.id, Math.floor(now / 1000))), at: now, until: now + 4500, edge: f.edge });
        break outer;
      }
    }
  }

  // ---- replenish: only into free space, outside the view, clear of junction boxes
  let target = 0;
  if (state.tick % 15 === 0 || state.target == null) {
    for (const ei of simIds) { const e = map.edges[ei]; const l = edgeLanes(e); target += (edgeLen(map, ei) * (l.f + l.b)) / (AMB_SPACING[level(ei)] * (isFreeway(e) ? 1.5 : 1) * (rank(e) <= 2 ? 1.6 : 1)); }
    state.target = Math.min(cap, Math.round(target));
  }
  const outside = viewBox(view, 12);
  for (let j = 0; j < 3 && simIds.length && state.cars.length < state.target; j++) {
    const ei = simIds[hashSeed('rep', state.tick, j) % simIds.length];
    const e = map.edges[ei], lvl = level(ei);
    const dirs = dirsOf(e); if (!dirs.length) continue;
    const dir = dirs[hashSeed('rd', state.tick, j) % dirs.length];
    const n = lanesFor(e, dir), lo = loLane(map, ei, dir), lane = lo + (hashSeed('rl', state.tick, j) % (n - lo));
    const kind = AMB_KINDS[hashSeed('k', ei, state.tick) % AMB_KINDS.length], [len, wid] = dimsOf(kind);
    const a = startNode(map, ei, dir), L = edgeLen(map, ei);
    const s = (isJunction(I, signals, a) ? boxR(I, a) : 0) + len / 2 + 2;
    if (s + len > L - 4) continue;
    if ((state.locks.get(a) || []).length) continue;
    const c = { edge: ei, dir, lane, s, kind, len, wid, color: AMB_PALETTE[hashSeed('c', ei, state.tick) % AMB_PALETTE.length], temper: 0.88 + rnd('t', ei, state.tick) * 0.24, hops: 0, plan: [], locks: [] };
    const p = rawPose(map, c);
    if (pointInBox(p, outside)) continue; // never pop into view
    if (inFlipsQuietZone(map, p.x, p.y, 4) || edgeTouchesFlipsQuiet(map, ei)) continue;
    const l = lanes.get(lkey(ei, dir, lane)) || [];
    if (l.some((o) => Math.abs(o.s - s) < (o.len + len) / 2 + AMB_S0 + 10)) continue;
    c.hd = p.ang; const b = carBody(p, len, wid);
    if (hits(b, null, 3, ei)) continue;
    c.id = state.nid++; c.v = Math.min(AMB_V_CAP, speedLimit(e, dir).mps * AMB_CONG_MUL[lvl] * c.temper * 0.6); c.alpha = 1;
    c._g = { c, b }; gadd(c._g);
    state.cars.push(c); state.stats.spawned++;
    refreshPlan(map, adj, c, inBox);
  }
  for (const c of state.cars) delete c._g;
  return state;
}

/** Polyline a car sweeps through a junction box: stop line → node (in lane) → node (out lane) → box exit. */
function movementPath(map, seg, out, R, len) {
  const P = (edge, dir, lane, s) => rawPose(map, { edge, dir, lane, s });
  const Lin = edgeLen(map, seg.edge);
  const pts = [P(seg.edge, seg.dir, seg.lane, Math.max(0, Lin - R - len / 2)), P(seg.edge, seg.dir, seg.lane, Lin)];
  if (out) { const Lo = edgeLen(map, out.edge); pts.push(P(out.edge, out.dir, out.lane, 0), P(out.edge, out.dir, out.lane, Math.min(Lo, R + len / 2))); }
  return pts;
}
function segDist(a, b, c, d) { // min distance between segments ab and cd
  const pt = (p, q, r) => { const dx = r.x - q.x, dy = r.y - q.y, L2 = dx * dx + dy * dy || 1e-9; const t = Math.max(0, Math.min(1, ((p.x - q.x) * dx + (p.y - q.y) * dy) / L2)); return Math.hypot(p.x - q.x - t * dx, p.y - q.y - t * dy); };
  const cross = (o, p, q) => (p.x - o.x) * (q.y - o.y) - (p.y - o.y) * (q.x - o.x);
  const d1 = cross(a, b, c), d2 = cross(a, b, d), d3 = cross(c, d, a), d4 = cross(c, d, b);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return 0;
  return Math.min(pt(a, c, d), pt(b, c, d), pt(c, a, b), pt(d, a, b));
}
function pathGap(p, q) {
  let m = Infinity;
  for (let i = 0; i + 1 < p.length; i++) for (let j = 0; j + 1 < q.length; j++) m = Math.min(m, segDist(p[i], p[i + 1], q[j], q[j + 1]));
  return m;
}

function releaseLock(state, n, id) {
  const hs = state.locks.get(n); if (!hs) return;
  const k = hs.filter((x) => x.id !== id);
  if (k.length) state.locks.set(n, k); else state.locks.delete(n);
}
