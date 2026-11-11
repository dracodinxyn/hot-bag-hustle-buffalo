/**
 * Divided-highway layout for Buffalo's expressways (I-190, I-90, I-290, NY 33, NY 198, NY 5).
 * Mainline carriageways are 3 lanes each way with a drawn concrete median between them.
 * Ramps / exits may be 1–2 lanes (a clean taper at the gore). Lane offsets and the
 * painted road both use the same outward shift so cars stay in their lane.
 */
import { edgeLanes, roadWidth, rightNormal, isFreeway, isRamp } from './roads.mjs';

export const MAINLINE_LANES = 3;
export const MEDIAN_W = 8;
export const PAIR_MAX_M = 52;

export function isHighwayMainline(e) {
  if (!e) return false;
  if (e.hw === 'motorway') return true;
  // one-way trunks are the divided expressways (Kensington 33, Scajaquada 198, parts of NY 5)
  return e.hw === 'trunk' && (e.ow | 0) !== 0;
}

const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

function oneDir(e) {
  const ow = e.ow | 0;
  if (ow === 1) return 1;
  if (ow === -1) return -1;
  const l = edgeLanes(e);
  if (l.f && !l.b) return 1;
  if (l.b && !l.f) return -1;
  return 0;
}

function setMainlineLanes(e) {
  const d = oneDir(e);
  if (d >= 0 && (e.ow | 0) !== -1) { e.lf = MAINLINE_LANES; e.lb = 0; e.ow = 1; e.ct = 0; }
  else { e.lf = 0; e.lb = MAINLINE_LANES; e.ow = -1; e.ct = 0; }
}

function setRampLanes(e) {
  const l = edgeLanes(e);
  const clamp = (n) => Math.max(1, Math.min(2, n || 1));
  if ((e.ow | 0) === -1 || (l.b && !l.f)) { e.lb = clamp(l.b); e.lf = 0; e.ow = -1; }
  else { e.lf = clamp(l.f); e.lb = 0; if ((e.ow | 0) === 0) e.ow = 1; }
  e.ct = 0;
}

function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, q = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / q));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

/** Shift the A/B ends of an edge in the a→b right-normal frame by e.sh. */
export function shiftedEnds(map, e) {
  const A = map.nodes[e.a], B = map.nodes[e.b];
  const sh = e.sh || 0;
  if (!sh) return [A, B];
  const n = rightNormal(A.x, A.y, B.x, B.y);
  return [
    { x: A.x + n.x * sh, y: A.y + n.y * sh },
    { x: B.x + n.x * sh, y: B.y + n.y * sh },
  ];
}

function midOf(map, e) {
  const A = map.nodes[e.a], B = map.nodes[e.b];
  return { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 };
}

/**
 * Normalize mainline / ramp lanes, push opposite carriageways apart so a median fits,
 * and stash median segments on `map.highway`. Mutates edges (lf/lb/ow/sh only).
 */
export function installHighwayLayout(map) {
  const edges = map.edges, nodes = map.nodes;
  const main = [];
  edges.forEach((e, i) => {
    e.sh = 0;
    if (isHighwayMainline(e)) { setMainlineLanes(e); main.push(i); }
    else if (isRamp(e)) setRampLanes(e);
  });

  const CELL = 70, grid = new Map();
  const heading = (e, d) => {
    const A = nodes[e.a], B = nodes[e.b];
    return Math.atan2((B.y - A.y) * d, (B.x - A.x) * d);
  };
  for (const i of main) {
    const m = midOf(map, edges[i]);
    const k = Math.floor(m.x / CELL) + ',' + Math.floor(m.y / CELL);
    let b = grid.get(k); if (!b) grid.set(k, (b = [])); b.push(i);
  }

  const partner = new Int32Array(edges.length).fill(-1);
  const medians = [];

  const consider = (i, j) => {
    if (i === j || partner[i] >= 0 || partner[j] >= 0) return;
    const e = edges[i], f = edges[j];
    const d1 = oneDir(e) || 1, d2 = oneDir(f) || 1;
    const A = nodes[e.a], B = nodes[e.b], C = nodes[f.a], D = nodes[f.b];
    const h1 = heading(e, d1), h2 = heading(f, d2);
    if (Math.abs(wrap(h1 - h2)) < 2.4) return; // not opposite-bound
    const M = midOf(map, e);
    const dist = Math.min(segDist(M.x, M.y, C.x, C.y, D.x, D.y), segDist((A.x + B.x) / 2, (A.y + B.y) / 2, C.x, C.y, D.x, D.y));
    if (dist > PAIR_MAX_M) return;
    // outward = away from the other carriageway, expressed in each edge's a→b right-normal
    const nE = rightNormal(A.x, A.y, B.x, B.y);
    const nF = rightNormal(C.x, C.y, D.x, D.y);
    const Fx = (C.x + D.x) / 2, Fy = (C.y + D.y) / 2;
    const vx = M.x - Fx, vy = M.y - Fy;
    // If they're almost on top of each other, fall back to "right of travel" (median on the left).
    const awayE = (Math.hypot(vx, vy) < 1.2) ? (d1 === 1 ? 1 : -1) : Math.sign(vx * nE.x + vy * nE.y) || (d1 === 1 ? 1 : -1);
    const awayF = (Math.hypot(vx, vy) < 1.2) ? (d2 === 1 ? 1 : -1) : Math.sign((-vx) * nF.x + (-vy) * nF.y) || (d2 === 1 ? 1 : -1);
    const need = roadWidth(e) / 2 + roadWidth(f) / 2 + MEDIAN_W;
    const push = Math.max(0, (need - dist) / 2);
    e.sh = (e.sh || 0) + awayE * push;
    f.sh = (f.sh || 0) + awayF * push;
    partner[i] = j; partner[j] = i;
    // median runs between the inner edges of the (shifted) carriageways
    const sE = shiftedEnds(map, e), sF = shiftedEnds(map, f);
    const inE = rightNormal(sE[0].x, sE[0].y, sE[1].x, sE[1].y);
    const sign = -awayE; // toward the partner
    const halfW = roadWidth(e) / 2, halfF = roadWidth(f) / 2;
    const inF = rightNormal(sF[0].x, sF[0].y, sF[1].x, sF[1].y);
    const a1x = sE[0].x + inE.x * sign * halfW, a1y = sE[0].y + inE.y * sign * halfW;
    const a2x = sE[1].x + inE.x * sign * halfW, a2y = sE[1].y + inE.y * sign * halfW;
    const b1x = sF[0].x + inF.x * (-awayF) * halfF, b1y = sF[0].y + inF.y * (-awayF) * halfF;
    const b2x = sF[1].x + inF.x * (-awayF) * halfF, b2y = sF[1].y + inF.y * (-awayF) * halfF;
    medians.push({
      ax: (a1x + b1x) / 2, ay: (a1y + b1y) / 2,
      bx: (a2x + b2x) / 2, by: (a2y + b2y) / 2,
      w: Math.max(3.2, Math.min(MEDIAN_W + 1, Math.hypot((a1x - b1x), (a1y - b1y)) * 0.9 || MEDIAN_W)),
    });
  };

  for (const i of main) {
    if (partner[i] >= 0) continue;
    const e = edges[i], M = midOf(map, e);
    const gx = Math.floor(M.x / CELL), gy = Math.floor(M.y / CELL);
    let best = null;
    for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) {
      const b = grid.get((gx + dx) + ',' + (gy + dy)); if (!b) continue;
      for (const j of b) {
        if (j === i || partner[j] >= 0) continue;
        const f = edges[j];
        const d1 = oneDir(e) || 1, d2 = oneDir(f) || 1;
        if (Math.abs(wrap(heading(e, d1) - heading(f, d2))) < 2.4) continue;
        const C = nodes[f.a], D = nodes[f.b];
        const dist = segDist(M.x, M.y, C.x, C.y, D.x, D.y);
        if (dist <= PAIR_MAX_M && (!best || dist < best.d)) best = { j, d: dist };
      }
    }
    if (best) consider(i, best.j);
  }

  map.highway = { medians, paired: partner, mainline: main.length };
  return map.highway;
}

/** Cartoony concrete Jersey-barrier median with a grassy strip. */
export function drawMedians(c, map, view, z) {
  const segs = map.highway?.medians;
  if (!segs || !segs.length || z < 0.22) return;
  const pad = 20;
  const minX = view.minX - pad, maxX = view.maxX + pad, minY = view.minY - pad, maxY = view.maxY + pad;
  const grass = [], wall = [];
  for (const s of segs) {
    if (Math.max(s.ax, s.bx) < minX || Math.min(s.ax, s.bx) > maxX || Math.max(s.ay, s.by) < minY || Math.min(s.ay, s.by) > maxY) continue;
    grass.push(s.ax, s.ay, s.bx, s.by, s.w);
    wall.push(s.ax, s.ay, s.bx, s.by, Math.max(1.4, s.w * 0.38));
  }
  const stroke = (arr, style, useW) => {
    if (!arr.length) return;
    c.strokeStyle = style; c.lineCap = 'butt'; c.lineJoin = 'round';
    // group by rounded width
    const groups = new Map();
    for (let i = 0; i < arr.length; i += 5) {
      const w = Math.round(arr[i + 4] * 4) / 4;
      let g = groups.get(w); if (!g) groups.set(w, (g = []));
      g.push(arr[i], arr[i + 1], arr[i + 2], arr[i + 3]);
    }
    for (const [w, pts] of groups) {
      c.lineWidth = useW(w);
      c.beginPath();
      for (let i = 0; i < pts.length; i += 4) { c.moveTo(pts[i], pts[i + 1]); c.lineTo(pts[i + 2], pts[i + 3]); }
      c.stroke();
    }
  };
  stroke(grass, '#6cbf4a', (w) => w);
  stroke(wall, '#c9c3b4', (w) => w);
  // thin barrier highlights
  stroke(wall, '#8b8370', (w) => Math.max(0.6, w * 0.35));
}
