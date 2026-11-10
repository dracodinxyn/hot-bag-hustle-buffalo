/**
 * Traffic signals on a WALL-CLOCK timer (deterministic, offline-safe).
 * data/buffalo-map.json has no highway=traffic_signals nodes, so signals are
 * DERIVED: intersections where >= 3 major-road edges (trunk/primary/secondary/
 * tertiary, not motorways) meet, at least one of them an arterial, thinned to one
 * signal per 80 m. If a future map adds `signals: [nodeIds]`,
 * those are used instead.
 *
 * Two axes per intersection (roughly E–W vs N–S by approach bearing):
 *   axis 0: green 0–25s, yellow 25–29s, all-red 29–30s
 *   axis 1: green 30–55s, yellow 55–59s, all-red 59–60s
 * Each node gets a stable per-node offset so the whole city isn't in lockstep.
 */
import { hashSeed } from './comedy.mjs';

export const SIGNAL_CYCLE_MS = 60000;
export const SIGNAL_GREEN_MS = 25000;
export const SIGNAL_YELLOW_MS = 4000;
export const SIGNAL_ALLRED_MS = 1000;
export const SIGNAL_SPACING_M = 80;
const ARTERIAL = new Set(['trunk', 'primary', 'secondary']);
const MAJOR = new Set(['trunk', 'primary', 'secondary', 'tertiary', 'trunk_link', 'primary_link', 'secondary_link']);

export function buildSignals(map) {
  const set = new Set();
  if (Array.isArray(map.signals) && map.signals.length) {
    for (const n of map.signals) if (Number.isInteger(n)) set.add(n);
    return { set, source: 'osm' };
  }
  const deg = new Map(), hi = new Map(), grade = new Set();
  // R8: no lights on expressway ramps / bridges (free-flow interchanges).
  for (const e of map.edges) if (e.hw === 'motorway' || e.hw === 'motorway_link' || e.br || e.tn) { grade.add(e.a); grade.add(e.b); }
  for (const e of map.edges) {
    if (!MAJOR.has(e.hw)) continue;
    for (const n of [e.a, e.b]) {
      deg.set(n, (deg.get(n) || 0) + 1);
      if (ARTERIAL.has(e.hw)) hi.set(n, (hi.get(n) || 0) + 1);
    }
  }
  // >=3 major edges with at least one arterial, then thin to one signal per ~SIGNAL_SPACING_M
  // (dual-carriageway junctions are several OSM nodes; real Buffalo has a few hundred signals, not thousands).
  const cand = [...deg].filter(([n, d]) => d >= 3 && (hi.get(n) || 0) >= 1 && !grade.has(n)).map(([n]) => n).sort((a, b) => a - b);
  const cell = SIGNAL_SPACING_M, grid = new Map(), key = (x, y) => Math.floor(x / cell) + ',' + Math.floor(y / cell);
  for (const n of cand) {
    const p = map.nodes[n];
    if (!p) continue;
    let ok = true;
    const gx = Math.floor(p.x / cell), gy = Math.floor(p.y / cell);
    for (let dx = -1; dx <= 1 && ok; dx++) for (let dy = -1; dy <= 1 && ok; dy++) {
      for (const m of grid.get((gx + dx) + ',' + (gy + dy)) || []) { const q = map.nodes[m]; if (Math.hypot(p.x - q.x, p.y - q.y) < cell) { ok = false; break; } }
    }
    if (!ok) continue;
    set.add(n);
    const k = key(p.x, p.y); (grid.get(k) || grid.set(k, []).get(k)).push(n);
  }
  return { set, source: 'derived-major-intersections' };
}

export function nodeOffsetMs(node) { return hashSeed('sig', node) % SIGNAL_CYCLE_MS; }

/** Axis of an edge (0 ≈ E–W, 1 ≈ N–S) — same for both directions. */
export function edgeAxis(map, ei) {
  const e = map.edges[ei];
  if (!e) return 0;
  const A = map.nodes[e.a], B = map.nodes[e.b];
  return Math.abs(B.x - A.x) >= Math.abs(B.y - A.y) ? 0 : 1;
}

/** {state:'green'|'yellow'|'red', nextGreenAt, phaseMs} for an axis at wall time t. */
export function signalState(node, axis, t) {
  const local = ((t + nodeOffsetMs(node)) % SIGNAL_CYCLE_MS + SIGNAL_CYCLE_MS) % SIGNAL_CYCLE_MS;
  const ph = (local - (axis ? SIGNAL_CYCLE_MS / 2 : 0) + SIGNAL_CYCLE_MS) % SIGNAL_CYCLE_MS;
  let state;
  if (ph < SIGNAL_GREEN_MS) state = 'green';
  else if (ph < SIGNAL_GREEN_MS + SIGNAL_YELLOW_MS) state = 'yellow';
  else state = 'red';
  const nextGreenAt = state === 'green' ? t : t + (SIGNAL_CYCLE_MS - ph);
  return { state, nextGreenAt, phaseMs: ph };
}

/** Wall time a vehicle arriving at `t` may proceed (yellow counts as stop for arrivals). */
export function proceedAt(signals, map, node, edgeIn, t) {
  if (!signals?.set?.has(node)) return t;
  const s = signalState(node, edgeAxis(map, edgeIn), t);
  return s.state === 'green' ? t : s.nextGreenAt;
}
