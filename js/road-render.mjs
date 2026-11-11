/**
 * Road drawing from OSM tags (R8): width by lane count, casing by class, freeway look,
 * bridges over everything else, lane paint (double yellow, dashed white lane lines, freeway
 * edge lines), one-way arrows, route shields and posted speed-limit signs.
 * All paths are batched by style so a phone draws a few dozen strokes per frame, not thousands.
 */
import { edgeLanes, laneWidth, roadWidth, laneOffset, rightNormal, roadStyle, hasPaint, isFreeway, isRamp, rank, speedLimit, routeShield, lanesFor } from './roads.mjs';
import { shiftedEnds } from './highway.mjs';

const KIND_ORDER = ['service', 'local', 'collector', 'arterial', 'ramp', 'freeway'];
const SIGN_CELL = 320, SHIELD_CELL = 900, GRID = 250;

function gridAdd(G, x, y, item) { const k = Math.floor(x / GRID) + ',' + Math.floor(y / GRID); (G.get(k) || G.set(k, []).get(k)).push(item); }
function gridQuery(G, v) {
  const out = [];
  for (let gx = Math.floor(v.minX / GRID); gx <= Math.floor(v.maxX / GRID); gx++) for (let gy = Math.floor(v.minY / GRID); gy <= Math.floor(v.maxY / GRID); gy++) {
    const l = G.get(gx + ',' + gy); if (l) for (const it of l) out.push(it);
  }
  return out;
}

/** Precompute speed-limit sign and shield positions once per map (deterministic). */
export function buildRoadDecor(map) {
  const signs = new Map(), shields = new Map(), usedSign = new Set(), usedShield = new Set();
  let nSigns = 0, nShields = 0;
  map.edges.forEach((e, ei) => {
    const A = map.nodes[e.a], B = map.nodes[e.b];
    const L = Math.hypot(B.x - A.x, B.y - A.y);
    if (rank(e) >= 2 && e.hw !== 'service' && L > 30) {
      const dir = lanesFor(e, 1) > 0 ? 1 : -1;
      const lim = speedLimit(e, dir);
      const mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2;
      const key = (e.n || e.hw) + '|' + lim.mph + '|' + Math.floor(mx / SIGN_CELL) + ',' + Math.floor(my / SIGN_CELL);
      if (!usedSign.has(key)) {
        usedSign.add(key);
        const P = dir === 1 ? A : B, Q = dir === 1 ? B : A, nrm = rightNormal(P.x, P.y, Q.x, Q.y);
        const off = roadWidth(e) / 2 + 4;
        const x = P.x + (Q.x - P.x) * 0.4 + nrm.x * off, y = P.y + (Q.y - P.y) * 0.4 + nrm.y * off;
        gridAdd(signs, x, y, { x, y, mph: lim.mph, source: lim.source, ei }); nSigns++;
      }
    }
    const sh = e.r && (isFreeway(e) || rank(e) >= 5) ? routeShield(e.r) : null;
    if (sh && L > 20) {
      const mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2;
      const key = e.r + '|' + Math.floor(mx / SHIELD_CELL) + ',' + Math.floor(my / SHIELD_CELL);
      if (!usedShield.has(key)) { usedShield.add(key); gridAdd(shields, mx, my, { x: mx, y: my, ...sh, freeway: isFreeway(e) }); nShields++; }
    }
  });
  const order = new Float64Array(map.edges.length);
  map.edges.forEach((e, i) => { order[i] = (e.br ? 1000 : 0) + (e.tn ? -1000 : 0) + (e.ly | 0) * 10 + rank(e); });
  return { signs, shields, order, nSigns, nShields };
}

function strokeSeg(path, A, B, off, nrm) {
  path.push(A.x + nrm.x * off, A.y + nrm.y * off, B.x + nrm.x * off, B.y + nrm.y * off);
}
function flush(c, segs, style, width, dash = null) {
  if (!segs.length) return;
  c.strokeStyle = style; c.lineWidth = width; c.setLineDash(dash || []);
  c.beginPath();
  for (let i = 0; i < segs.length; i += 4) { c.moveTo(segs[i], segs[i + 1]); c.lineTo(segs[i + 2], segs[i + 3]); }
  c.stroke();
}

/** Draw all roads for the given edge ids. z = pixels per metre. */
export function drawRoads(c, map, eids, z, decor, view) {
  const MIN_PX = { freeway: 3.2, ramp: 2, arterial: 2.6, collector: 2.1, local: 1.6, service: 1.1 };
  const sorted = Array.from(eids).sort((a, b) => decor.order[a] - decor.order[b]);
  const ground = [], bridges = [];
  for (const ei of sorted) (map.edges[ei].br ? bridges : ground).push(ei);
  c.lineCap = 'round'; c.lineJoin = 'round';
  const drawLayer = (list, isBridge) => {
    // group by kind then by width (rounded) so each group is one stroke
    const groups = new Map();
    for (const ei of list) {
      const e = map.edges[ei], st = roadStyle(e), w = Math.max(MIN_PX[st.kind] / z, roadWidth(e));
      const k = KIND_ORDER.indexOf(st.kind) * 1000 + Math.round(w * 4);
      let g = groups.get(k); if (!g) { g = { st, w, segs: [] }; groups.set(k, g); }
      const [A, B] = shiftedEnds(map, e);
      g.segs.push(A.x, A.y, B.x, B.y);
    }
    const keys = [...groups.keys()].sort((a, b) => a - b);
    const casing = (st) => (isBridge ? '#0b0c0f' : st.casing);
    for (const k of keys) { const g = groups.get(k); flush(c, g.segs, casing(g.st), g.w + Math.max(g.st.kind === 'freeway' || g.st.kind === 'ramp' ? 3.2 : 2.2, (z < 0.5 ? 1.2 : 0) / z) + (isBridge ? 2.5 : 0)); }
    for (const k of keys) { const g = groups.get(k); flush(c, g.segs, g.st.fill, g.w); }
  };
  drawLayer(ground, false);
  if (bridges.length) drawLayer(bridges, true);
  c.lineCap = 'butt';
  // ---- lane paint (only when lanes are big enough to read)
  if (z >= 0.65) {
    const yellow = [], white = [], whiteDash = [], arrows = [];
    for (const ei of sorted) {
      const e = map.edges[ei];
      const [A, B] = shiftedEnds(map, e);
      const L = Math.hypot(B.x - A.x, B.y - A.y); if (L < 2) continue;
      const l = edgeLanes(e), w = laneWidth(e), nrm = rightNormal(A.x, A.y, B.x, B.y);
      const paint = hasPaint(e);
      if (paint && l.f && l.b) { // two-way: double yellow (or turn-lane pair)
        const h = l.ct ? w / 2 : 0.45;
        strokeSeg(yellow, A, B, h, nrm); strokeSeg(yellow, A, B, -h, nrm);
      }
      if (paint) for (const dir of [1, -1]) { // dashed white between same-direction lanes
        const n = dir === 1 ? l.f : l.b; if (n < 2) continue;
        for (let k = 0; k < n - 1; k++) {
          const off = (laneOffset(e, dir, k) + laneOffset(e, dir, k + 1)) / 2 * dir; // a→b frame
          strokeSeg(whiteDash, A, B, off, nrm);
        }
      }
      if (isFreeway(e) || isRamp(e)) { // solid edge lines; yellow on the left of a one-way carriageway
        const half = ((l.f + l.b + l.ct) * w) / 2;
        if (l.f && l.b) { strokeSeg(white, A, B, half, nrm); strokeSeg(white, A, B, -half, nrm); }
        else { const dir = l.f ? 1 : -1; strokeSeg(white, A, B, half * dir, nrm); strokeSeg(yellow, A, B, -half * dir, nrm); }
      }
      if ((e.ow | 0) !== 0 && !isFreeway(e) && L > 35 && z >= 0.8) { // one-way arrows
        const dir = e.ow === 1 ? 1 : -1;
        const P = dir === 1 ? A : B, Q = dir === 1 ? B : A;
        const ux = (Q.x - P.x) / L, uy = (Q.y - P.y) / L;
        for (let d = Math.min(L / 2, 35); d < L - 15; d += 80) arrows.push(P.x + ux * d, P.y + uy * d, ux, uy);
      }
    }
    flush(c, yellow, '#e8b923', 0.55);
    flush(c, white, '#e9edf2cc', 0.55);
    flush(c, whiteDash, '#e9edf2d0', 0.7, [6, 10]);
    c.setLineDash([]);
    if (arrows.length) {
      c.fillStyle = '#f1f1f1cc'; c.beginPath();
      for (let i = 0; i < arrows.length; i += 4) {
        const x = arrows[i], y = arrows[i + 1], ux = arrows[i + 2], uy = arrows[i + 3], px = -uy, py = ux;
        c.moveTo(x + ux * 5, y + uy * 5); c.lineTo(x - ux * 2 + px * 2.6, y - uy * 2 + py * 2.6); c.lineTo(x - ux * 0.5, y - uy * 0.5); c.lineTo(x - ux * 2 - px * 2.6, y - uy * 2 - py * 2.6); c.closePath();
        c.moveTo(x - ux * 0.5 + px * 0.7, y - uy * 0.5 + py * 0.7); c.lineTo(x - ux * 7 + px * 0.7, y - uy * 7 + py * 0.7); c.lineTo(x - ux * 7 - px * 0.7, y - uy * 7 - py * 0.7); c.lineTo(x - ux * 0.5 - px * 0.7, y - uy * 0.5 - py * 0.7); c.closePath();
      }
      c.fill();
    }
  }
}

/** Route shields (I-190, NY 33, NY 198 …) at a constant screen size. */
export function drawShields(c, decor, view, z) {
  if (z > 1.6) return;
  const s = 1 / z;
  c.textAlign = 'center'; c.textBaseline = 'middle';
  for (const sh of gridQuery(decor.shields, view)) {
    if (!sh.freeway && z < 0.3) continue;
    c.save(); c.translate(sh.x, sh.y); c.scale(s, s);
    const w = 10 + sh.text.length * 6;
    if (sh.kind === 'interstate') {
      c.fillStyle = '#fff'; c.beginPath(); c.moveTo(-w / 2 - 1, -10); c.lineTo(w / 2 + 1, -10); c.quadraticCurveTo(w / 2 + 3, 4, 0, 12); c.quadraticCurveTo(-w / 2 - 3, 4, -w / 2 - 1, -10); c.fill();
      c.fillStyle = '#1b3fa0'; c.beginPath(); c.moveTo(-w / 2, -5); c.lineTo(w / 2, -5); c.quadraticCurveTo(w / 2 + 2, 4, 0, 10.5); c.quadraticCurveTo(-w / 2 - 2, 4, -w / 2, -5); c.fill();
      c.fillStyle = '#c8102e'; c.fillRect(-w / 2, -9, w, 4);
      c.fillStyle = '#fff'; c.font = 'bold 9px Arial'; c.fillText(sh.text, 0, 2);
    } else if (sh.kind === 'us') {
      c.fillStyle = '#111'; c.fillRect(-w / 2 - 2, -10, w + 4, 20); c.fillStyle = '#fff'; c.beginPath(); c.ellipse(0, 0, w / 2, 9, 0, 0, 7); c.fill();
      c.fillStyle = '#111'; c.font = 'bold 9px Arial'; c.fillText(sh.text, 0, 0.5);
    } else {
      c.fillStyle = '#111'; c.fillRect(-w / 2 - 2, -9, w + 4, 18);
      c.fillStyle = '#fff'; c.fillRect(-w / 2, -7, w, 14);
      c.fillStyle = '#111'; c.font = 'bold 9px Arial'; c.fillText(sh.text, 0, 0.5);
    }
    c.restore();
  }
  c.textBaseline = 'alphabetic';
}

/** Posted speed-limit signs, drawn when zoomed in enough to read them. */
export function drawSpeedSigns(c, decor, view, z) {
  if (z < 0.85) return;
  const s = Math.min(1.4, 1.1 / z);
  c.textAlign = 'center'; c.textBaseline = 'middle';
  for (const g of gridQuery(decor.signs, view)) {
    c.save(); c.translate(g.x, g.y); c.scale(s, s);
    c.fillStyle = '#000'; c.fillRect(-6.5, -8.5, 13, 17);
    c.fillStyle = '#fff'; c.fillRect(-5.8, -7.8, 11.6, 15.6);
    c.fillStyle = '#000'; c.font = 'bold 2.6px Arial'; c.fillText('SPEED', 0, -5.4); c.fillText('LIMIT', 0, -2.6);
    c.font = 'bold 6.2px Arial'; c.fillText(String(g.mph), 0, 3.4);
    if (g.source !== 'osm') { c.fillStyle = '#888'; c.font = '2px Arial'; c.fillText('est.', 0, 6.6); }
    c.restore();
  }
  c.textBaseline = 'alphabetic';
}
