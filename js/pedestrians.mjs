/**
 * City sidewalk pedestrians. They stay off the roadway, skip Flip's quiet disk,
 * and dive out of the way of cars — comedy, never a crash scene.
 */
import { inFlipsQuietZone } from './flips-corner.mjs';
import { bodiesOverlap, carBody } from './ambient-traffic.mjs';
import { isFreeway, isRamp, rank, edgeLanes, LANE_W } from './roads.mjs';

export const PED_CAP = 48;
export const PED_R = 0.7;
export const WALK_MPS = 1.35;
export const DIVE_S = 0.9;
export const CURB = 3.4;

const COATS = ['#c4453c', '#2b6cff', '#2e8b57', '#d4a017', '#6b4c9a', '#e07a3d', '#3d3d3d', '#1a6b8a'];

function hypot(x, y) { return Math.hypot(x, y); }

function walkable(e) {
  return !!(e && !isFreeway(e) && !isRamp(e) && rank(e) <= 4);
}

function sidewalkOff(e) {
  const L = edgeLanes(e) || { f: 1, b: 1 };
  const n = Math.max(L.f || 0, L.b || 0, 1);
  return n * (LANE_W / 2) + CURB;
}

function ends(map, ei) {
  const e = map.edges[ei]; if (!e) return null;
  const A = map.nodes[e.a], B = map.nodes[e.b];
  const dx = B.x - A.x, dy = B.y - A.y, L = hypot(dx, dy) || 1;
  return { e, A, B, dx, dy, L, ux: dx / L, uy: dy / L, nx: dy / L, ny: -dx / L };
}

function poseOn(map, ei, t, side) {
  const g = ends(map, ei); if (!g) return null;
  const off = sidewalkOff(g.e) * (side < 0 ? -1 : 1);
  return {
    x: g.A.x + g.dx * t + g.nx * off,
    y: g.A.y + g.dy * t + g.ny * off,
    ang: Math.atan2(g.uy, g.ux) + (side < 0 ? Math.PI : 0),
  };
}

export function pedBody(p, pad = 0) {
  const r = PED_R + pad;
  return { x: p.x, y: p.y, ux: 1, uy: 0, hl: r, hw: r };
}

export function createPeds() {
  return { people: [], nid: 1, seeded: new Set() };
}

export function pedestriansOverlapCars(people, cars, pad = 0) {
  const hits = [];
  for (const p of people) {
    const pb = pedBody(p, pad);
    for (const c of cars) {
      const cb = c.hl != null ? c : carBody(c, c.len || 4.6, c.wid || 1.8);
      if (bodiesOverlap(pb, cb, 0)) hits.push({ ped: p.id, car: c.id });
    }
  }
  return hits;
}

function inBox(p, b, pad = 0) {
  return p.x >= b.minX - pad && p.x <= b.maxX + pad && p.y >= b.minY - pad && p.y <= b.maxY + pad;
}

function blocked(p, people, cars, map) {
  if (inFlipsQuietZone(map, p.x, p.y, 4)) return true;
  const pb = pedBody(p, 0.4);
  for (const o of people) {
    if (o === p || o.id === p.id) continue;
    if (hypot(o.x - p.x, o.y - p.y) < 1.6) return true;
  }
  for (const c of cars) {
    const cb = c.hl != null ? c : carBody(c, c.len || 4.6, c.wid || 1.8);
    if (bodiesOverlap(pb, cb, 1.2)) return true;
  }
  return false;
}

/** Prefer a connecting walkable edge at the node the pedestrian is arriving at. */
function nextEdge(map, ped, edgeIndex) {
  const g = ends(map, ped.ei); if (!g) return null;
  const node = ped.dir > 0 ? g.e.b : g.e.a;
  const list = edgeIndex.get(node) || [];
  for (const ei of list) {
    if (ei === ped.ei) continue;
    const e = map.edges[ei];
    if (!walkable(e)) continue;
    const dir = e.a === node ? 1 : e.b === node ? -1 : 0;
    if (!dir) continue;
    return { ei, dir, t: dir > 0 ? 0 : 1 };
  }
  return { ei: ped.ei, dir: -ped.dir, t: ped.dir > 0 ? 1 : 0 };
}

function buildIndex(map, edgeIds) {
  const idx = new Map();
  for (const ei of edgeIds) {
    const e = map.edges[ei]; if (!e || !walkable(e)) continue;
    (idx.get(e.a) || idx.set(e.a, []).get(e.a)).push(ei);
    (idx.get(e.b) || idx.set(e.b, []).get(e.b)).push(ei);
  }
  return idx;
}

export function stepPeds(state, map, dt, opts = {}) {
  const {
    box, edgeIds = [], cap = PED_CAP, now = 0, obstacles = [],
  } = opts;
  if (!state || !map || !box) return state;
  const h = Math.max(0, Math.min(0.2, dt || 0));
  const cars = obstacles;
  const idx = buildIndex(map, edgeIds);

  // Despawn far outside the view and anyone who wandered into the quiet disk.
  state.people = state.people.filter((p) => {
    if (!inBox(p, box, 40)) { state.seeded.delete(p.ei); return false; }
    if (inFlipsQuietZone(map, p.x, p.y, 2)) { state.seeded.delete(p.ei); return false; }
    return true;
  });

  for (const p of state.people) {
    if (p.diveUntil && now < p.diveUntil) {
      p.x += (p.ddx || 0) * h;
      p.y += (p.ddy || 0) * h;
      p.dived = true;
      continue;
    }
    p.dived = false;
    // Dive if a car body is closing in.
    let danger = null, best = 64;
    for (const c of cars) {
      const dx = p.x - c.x, dy = p.y - c.y, d = hypot(dx, dy);
      if (d < 7 && d < best) { best = d; danger = c; }
    }
    if (danger) {
      const g = ends(map, p.ei);
      const nx = g ? g.nx * p.side : 0, ny = g ? g.ny * p.side : 0;
      const awayX = p.x - danger.x, awayY = p.y - danger.y;
      const L = hypot(awayX, awayY) || 1;
      // Dive further onto the sidewalk, never toward the roadway.
      p.ddx = nx * 4 + (awayX / L) * 2;
      p.ddy = ny * 4 + (awayY / L) * 2;
      p.diveUntil = now + DIVE_S * 1000;
      p.dived = true;
      p.shout = true;
      continue;
    }
    const g = ends(map, p.ei);
    if (!g) continue;
    p.t += (p.dir * WALK_MPS * h) / g.L;
    if (p.t > 1 || p.t < 0) {
      const nxt = nextEdge(map, p, idx);
      if (nxt) { p.ei = nxt.ei; p.dir = nxt.dir; p.t = nxt.t; }
      else p.t = Math.max(0, Math.min(1, p.t));
    }
    const pose = poseOn(map, p.ei, p.t, p.side);
    if (pose) { p.x = pose.x; p.y = pose.y; p.ang = pose.ang; }
  }

  // Soft separation so two walkers never share a body.
  for (let i = 0; i < state.people.length; i++) {
    const a = state.people[i];
    for (let j = i + 1; j < state.people.length; j++) {
      const b = state.people[j];
      const dx = b.x - a.x, dy = b.y - a.y, d = hypot(dx, dy);
      if (d >= 1.6 || d < 1e-6) continue;
      const push = (1.6 - d) / 2;
      const ux = dx / d, uy = dy / d;
      a.x -= ux * push; a.y -= uy * push;
      b.x += ux * push; b.y += uy * push;
    }
  }

  // Spawn on unseeded walkable edges in view, never in the quiet zone or on a car.
  if (state.people.length < cap) {
    for (const ei of edgeIds) {
      if (state.people.length >= cap) break;
      if (state.seeded.has(ei)) continue;
      const e = map.edges[ei];
      if (!walkable(e)) continue;
      const g = ends(map, ei); if (!g || g.L < 12) continue;
      const mid = { x: (g.A.x + g.B.x) / 2, y: (g.A.y + g.B.y) / 2 };
      if (!inBox(mid, box, 0)) continue;
      const side = (ei % 2) ? 1 : -1;
      const t = 0.25 + ((ei * 17) % 50) / 100;
      const dir = (ei % 3) ? 1 : -1;
      const pose = poseOn(map, ei, t, side);
      if (!pose) continue;
      const p = {
        id: state.nid++, ei, t, side, dir,
        x: pose.x, y: pose.y, ang: pose.ang,
        hue: COATS[ei % COATS.length],
        dived: false, diveUntil: 0, shout: false,
      };
      if (blocked(p, state.people, cars, map)) continue;
      state.seeded.add(ei);
      state.people.push(p);
    }
  }
  return state;
}

export function drawPeds(c, state, z = 1) {
  if (!state?.people?.length || z < 0.45) return;
  for (const p of state.people) {
    const s = p.dived ? 0.85 : 1;
    c.save();
    c.translate(p.x, p.y);
    c.rotate(p.ang || 0);
    c.fillStyle = p.hue || '#c4453c';
    c.beginPath(); c.roundRect(-0.7 * s, -0.45 * s, 1.4 * s, 0.9 * s, 0.25); c.fill();
    c.fillStyle = '#f3d2b3';
    c.beginPath(); c.arc(0.55 * s, 0, 0.42 * s, 0, 7); c.fill();
    c.fillStyle = '#222';
    c.beginPath(); c.arc(0.7 * s, -0.12 * s, 0.08, 0, 7); c.fill();
    c.beginPath(); c.arc(0.7 * s, 0.12 * s, 0.08, 0, 7); c.fill();
    if (p.dived) {
      c.fillStyle = 'rgba(255,255,255,0.85)';
      c.font = '3.2px system-ui';
      c.textAlign = 'center';
      c.fillText('!', 0, -2.2);
    }
    c.restore();
  }
}
