/**
 * Flip's Corner — a small, respectful neighborhood tribute at Bailey & Broadway.
 *
 * A painted wall and a street sign with the nickname only. No likeness, no
 * biography, no mention of how anyone died, no wheelchair gags. The mural
 * sits back from the travel lanes so cars and pedestrians are never staged
 * against it in a way that could read as a crash. Fleet cars passing the
 * corner get a friendly honk, a little wave, and a short hustle boost.
 */
import { projectLonLat } from './graph.mjs';

/** Public intersection pin (Bailey Ave & Broadway). We snap to the real crossing. */
export const FLIPS_LAT = 42.897778;
export const FLIPS_LON = -78.81383;
export const FLIPS_NAME = "Flip's Corner";
export const FLIPS_BOOST_MUL = 1.05;
export const FLIPS_BOOST_MS = 60_000;
/** How close a fleet car must be to the intersection (on the street) to wave. */
export const FLIPS_PASS_R = 52;
/** Keep this disk around the mural itself clear of peds, crash FX, and traffic bodies. */
export const FLIPS_QUIET_R = 18;
const MURAL_SETBACK = 22;
const REENTER_MS = 120_000;

export function flipBoostMul(S, now) {
  const b = S?.econ?.flipBoost;
  if (!b || !Number.isFinite(b.until) || now >= b.until) return 1;
  return FLIPS_BOOST_MUL;
}

export function inFlipsQuietZone(map, x, y, pad = 0) {
  const F = map?.flips;
  if (!F) return false;
  const r = (F.quietR ?? FLIPS_QUIET_R) + pad;
  const dx = x - F.mx, dy = y - F.my;
  return dx * dx + dy * dy <= r * r;
}

export function edgeTouchesFlipsQuiet(map, ei) {
  const F = map?.flips, e = map?.edges?.[ei];
  if (!F || !e) return false;
  const A = map.nodes[e.a], B = map.nodes[e.b];
  if (!A || !B) return false;
  const r = F.quietR ?? FLIPS_QUIET_R;
  if (inFlipsQuietZone(map, A.x, A.y) || inFlipsQuietZone(map, B.x, B.y)) return true;
  // distance from mural to the segment
  const dx = B.x - A.x, dy = B.y - A.y, L2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((F.mx - A.x) * dx + (F.my - A.y) * dy) / L2));
  const px = A.x + dx * t, py = A.y + dy * t;
  return Math.hypot(F.mx - px, F.my - py) <= r;
}

function distToEdges(map, x, y, edgeIds) {
  let bd = Infinity;
  for (const i of edgeIds) {
    const e = map.edges[i], A = map.nodes[e.a], B = map.nodes[e.b];
    if (!A || !B) continue;
    const dx = B.x - A.x, dy = B.y - A.y, L2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - A.x) * dx + (y - A.y) * dy) / L2));
    const d = Math.hypot(x - (A.x + dx * t), y - (A.y + dy * t));
    if (d < bd) bd = d;
  }
  return bd;
}

function primaryDirs(map, ni) {
  const n = map.nodes[ni], out = [];
  for (const e of map.edges) {
    if (e.a !== ni && e.b !== ni) continue;
    const hw = e.hw || 'residential';
    if (hw !== 'primary' && hw !== 'secondary' && hw !== 'tertiary') continue;
    const o = map.nodes[e.a === ni ? e.b : e.a];
    out.push({ ang: Math.atan2(o.y - n.y, o.x - n.x), hw });
  }
  return out;
}

function isCrossing(dirs) {
  if (dirs.length < 3) return false;
  for (let i = 0; i < dirs.length; i++) for (let j = i + 1; j < dirs.length; j++) {
    let d = Math.abs(dirs[i].ang - dirs[j].ang) % Math.PI;
    if (d > Math.PI / 2) d = Math.PI - d;
    if (d > 0.6 && d < 1.2) return true; // ~35–70° after folding to [0,90], want ~90°
  }
  // 0.6 rad ≈ 34°, folded 90° is 1.57 — looser: 0.85–1.57
  return false;
}

function isPerpCrossing(dirs) {
  if (dirs.length < 3) return false;
  for (let i = 0; i < dirs.length; i++) for (let j = i + 1; j < dirs.length; j++) {
    let d = Math.abs(dirs[i].ang - dirs[j].ang) % Math.PI;
    if (d > Math.PI / 2) d = Math.PI - d;
    if (d >= Math.PI * 0.28) return true; // ≳50°
  }
  return false;
}

/** Nearest two-axis arterial crossing to a lat/lon pin. */
export function findStreetCrossing(map, lat, lon, maxR = 220) {
  const xy = projectLonLat(map, lat, lon);
  let best = -1, bd = Infinity;
  const R = map.routable;
  for (let i = 0; i < map.nodes.length; i++) {
    if (R && R.inMain && !R.inMain[i]) continue;
    const n = map.nodes[i];
    const d = Math.hypot(n.x - xy.x, n.y - xy.y);
    if (d > maxR || d >= bd) continue;
    if (!isPerpCrossing(primaryDirs(map, i))) continue;
    bd = d; best = i;
  }
  return best;
}

function pickMuralOffset(map, ni) {
  const n = map.nodes[ni];
  const dirs = primaryDirs(map, ni);
  const angs = [];
  for (const a of dirs) {
    const mid = a.ang + Math.PI / 4;
    angs.push(mid, mid + Math.PI / 2, mid + Math.PI, mid + 3 * Math.PI / 2);
  }
  if (!angs.length) angs.push(-3 * Math.PI / 4); // NW-ish in y-down
  const nearby = [];
  for (let i = 0; i < map.edges.length; i++) {
    const e = map.edges[i], A = map.nodes[e.a], B = map.nodes[e.b];
    if (Math.hypot((A.x + B.x) / 2 - n.x, (A.y + B.y) / 2 - n.y) < 80) nearby.push(i);
  }
  let best = null, bestClear = -1;
  for (const ang of angs) {
    const x = n.x + Math.cos(ang) * MURAL_SETBACK;
    const y = n.y + Math.sin(ang) * MURAL_SETBACK;
    const clear = distToEdges(map, x, y, nearby);
    if (clear > bestClear) { bestClear = clear; best = { x, y, ang, clear }; }
  }
  return best || { x: n.x - 16, y: n.y - 16, ang: -2.5, clear: 8 };
}

/**
 * Snap the tribute onto the map. Call after the routable index exists.
 * Stores map.flips = { node, ix, iy, mx, my, quietR, passR }.
 */
export function placeFlipsCorner(map, opts = {}) {
  if (!map) return null;
  if (map.flips && !opts.force) return map.flips;
  const lat = opts.lat ?? FLIPS_LAT, lon = opts.lon ?? FLIPS_LON;
  const node = findStreetCrossing(map, lat, lon);
  if (!Number.isInteger(node) || node < 0) {
    map.flips = null;
    return null;
  }
  const n = map.nodes[node];
  const mural = pickMuralOffset(map, node);
  map.flips = {
    node, ix: n.x, iy: n.y, mx: mural.x, my: mural.y, ang: mural.ang,
    setback: MURAL_SETBACK, roadClear: mural.clear,
    quietR: FLIPS_QUIET_R, passR: FLIPS_PASS_R,
    name: FLIPS_NAME,
  };
  return map.flips;
}

export const FLIPS_TOAST = '+5% hustle for 60s — Flip says keep hustling';

/**
 * If a parked-or-rolling fleet car has just entered the corner, start the
 * friendly wave + 60s hustle boost. Returns events for sfx / toast / floats.
 * Mid-air crash theater is never emitted from here.
 */
export function stepFlipsCorner(S, cars, now, map) {
  const F = map?.flips;
  const events = [];
  if (!F || !S) return events;
  S.econ ||= {};
  S.econ.flipSeen ||= {};
  const r2 = (F.passR ?? FLIPS_PASS_R) ** 2;
  for (const c of cars || []) {
    if (!c || c.status !== 'ok') continue;
    if (!Number.isFinite(c.x) || !Number.isFinite(c.y)) continue;
    const d2 = (c.x - F.ix) * (c.x - F.ix) + (c.y - F.iy) * (c.y - F.iy);
    const inside = d2 <= r2;
    const prev = S.econ.flipSeen[c.id] || { inside: false, at: 0 };
    if (inside && !prev.inside && now - (prev.at || 0) > REENTER_MS) {
      S.econ.flipBoost = { mul: FLIPS_BOOST_MUL, from: now, until: now + FLIPS_BOOST_MS, carId: c.id };
      events.push({ kind: 'flip-wave', car: c, text: FLIPS_TOAST, x: F.mx, y: F.my });
      S.econ.flipSeen[c.id] = { inside: true, at: now };
      F.waveUntil = now + 2200;
    } else {
      S.econ.flipSeen[c.id] = { inside, at: inside ? (prev.at || now) : prev.at };
    }
  }
  return events;
}

/** Painted wall + street-sign blade. Nickname only — no portrait, no figure. */
export function drawFlipsCorner(c, map, view, z = 1, now = 0) {
  const F = map?.flips;
  if (!F || z < 0.28) return;
  if (F.mx < view.minX - 40 || F.mx > view.maxX + 40 || F.my < view.minY - 40 || F.my > view.maxY + 40) return;
  const waving = now && F.waveUntil && now < F.waveUntil;
  const nod = waving ? Math.sin((F.waveUntil - now) / 80) * 0.08 : 0;
  c.save();
  c.translate(F.mx, F.my);
  c.rotate((F.ang || 0) + Math.PI / 2 + nod);
  // brick wall, set back from the lot line
  c.fillStyle = '#8a4a3a';
  c.fillRect(-7.5, -1.2, 15, 8.5);
  c.fillStyle = '#a35a48';
  for (let y = -0.6; y < 7; y += 1.4) {
    const ox = (Math.floor((y + 2) / 1.4) % 2) ? 1.1 : 0;
    for (let x = -7 + ox; x < 7; x += 2.3) c.fillRect(x, y, 2.05, 1.15);
  }
  // painted cream mural patch
  c.fillStyle = '#f3e2c4';
  c.fillRect(-6.2, 0.4, 12.4, 5.4);
  c.strokeStyle = '#c9a56a';
  c.lineWidth = 0.35;
  c.strokeRect(-6.2, 0.4, 12.4, 5.4);
  // nickname, painted — no likeness
  c.fillStyle = '#3a2a18';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = 'bold 2.1px "Trebuchet MS", system-ui, sans-serif';
  c.fillText("FLIP'S", 0, 2.1);
  c.fillText('CORNER', 0, 4.4);
  // street-sign post + blade (set on the sidewalk side of the wall)
  c.fillStyle = '#4a4f55';
  c.fillRect(-0.35, -10.5, 0.7, 10);
  c.save();
  c.translate(0, -9.2);
  c.rotate(nod * 0.6);
  c.fillStyle = '#2f6b4f';
  c.fillRect(-7.2, -1.15, 14.4, 2.3);
  c.fillStyle = '#f4f1e6';
  c.font = 'bold 1.55px "Trebuchet MS", system-ui, sans-serif';
  c.fillText(FLIPS_NAME.toUpperCase(), 0, 0.05);
  c.restore();
  c.restore();
}
