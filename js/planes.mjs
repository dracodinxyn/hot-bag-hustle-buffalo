/**
 * Planes at Buffalo Niagara (BUF) — pure functions, no DOM, driven by wall-clock time.
 *
 *   const planes = planesAt(MAP.airport, Date.now());
 *   for (const p of planes) drawPlane(p.x, p.y, p.rot, p.scale, p.shadow)   // game-side sprite
 *
 * Every CYCLE_MS (90 s) one plane lands and one takes off on the active runway end. The active
 * end ("flow") changes every FLOW_CYCLES cycles, weighted like Buffalo's prevailing south-west
 * winds (runway 23 most of the time). Speeds are game-compressed ("toy time"), geometry is real:
 * planes fly the extended runway centreline on a 3° glide slope and climb out at 7°.
 *
 * Coordinates: map metres, y grows south (pack yDown). hdg = true bearing in degrees (0 = north,
 * clockwise). rot = canvas rotation (radians) for a sprite that points UP (north) by default.
 * alt = metres above the runway. scale ≥ 1 grows with altitude (the plane is "closer" to the
 * camera); shadow = ground point under the plane offset for a low sun.
 */
export const CYCLE_MS = 90_000;
export const FLOW_CYCLES = 8;
export const GLIDE_DEG = 3;
export const CLIMB_DEG = 7;
export const APPROACH_M = 6000;
export const DEPART_M = 8000;
// phase timeline within a cycle (seconds)
export const T = Object.freeze({ approach: [0, 30], rollout: [30, 42], taxiIn: [42, 48], lineup: [48, 53], roll: [53, 63], climb: [63, 88] });
// landing ends with weights (BUF prevailing winds are SW → runway 23 is the busiest)
export const FLOW_WEIGHTS = Object.freeze({ '23': 0.55, '05': 0.15, '32': 0.2, '14': 0.1 });

const D2R = Math.PI / 180;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
function hash32(n) {
  let h = (n | 0) ^ 0x9e3779b9;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Unit vector for a true bearing in y-down map space. */
export function dirOf(hdg) { return { x: Math.sin(hdg * D2R), y: -Math.cos(hdg * D2R) }; }
export function bearing(ax, ay, bx, by) { return ((Math.atan2(bx - ax, -(by - ay)) / D2R) + 360) % 360; }

/** All runway ends as landing/take-off directions: from end `id` toward the opposite end. */
export function runwayEnds(airport) {
  const out = [];
  for (const rw of airport?.runways || []) {
    const [A, B] = rw.ends;
    for (const [s, e] of [[A, B], [B, A]]) {
      const hdg = bearing(s.x, s.y, e.x, e.y);
      out.push({ id: s.id, ref: rw.ref, x: s.x, y: s.y, ex: e.x, ey: e.y, hdg, length: Math.hypot(e.x - s.x, e.y - s.y), threshold: s.thresholdM || 0, width: rw.width || 45 });
    }
  }
  return out;
}

/** Active landing/take-off end for wall-clock time t (ms). */
export function activeEnd(airport, t) {
  const ends = runwayEnds(airport);
  if (!ends.length) return null;
  const flow = Math.floor(Math.floor(t / CYCLE_MS) / FLOW_CYCLES);
  const r = hash32(flow);
  let acc = 0, total = 0;
  for (const e of ends) total += FLOW_WEIGHTS[e.id] ?? 0.05;
  for (const e of ends) { acc += (FLOW_WEIGHTS[e.id] ?? 0.05) / total; if (r < acc) return e; }
  return ends[ends.length - 1];
}

const pt = (end, along, side = 0) => {
  const d = dirOf(end.hdg);
  return { x: end.x + d.x * along - d.y * side, y: end.y + d.y * along + d.x * side };
};
function plane(id, kind, phase, p, hdg, alt, progress, extra = {}) {
  const scale = 1 + alt / 350;
  return {
    id, kind, phase, x: p.x, y: p.y, hdg: (hdg + 360) % 360, rot: hdg * D2R, alt, scale,
    shadow: { x: p.x + alt * 0.45, y: p.y + alt * 0.45 }, progress, gearDown: alt < 300, ...extra,
  };
}
const smooth = (u) => u * u * (3 - 2 * u);

/** The arriving plane for cycle-local seconds s on landing end `end` (null when not visible). */
export function arrival(end, s, id = 'arr') {
  const td = end.threshold + 300; // touchdown point, metres past the runway end
  if (s >= T.approach[0] && s < T.approach[1]) {
    const u = (s - T.approach[0]) / (T.approach[1] - T.approach[0]);
    const dist = APPROACH_M * (1 - u); // metres before touchdown
    const alt = Math.tan(GLIDE_DEG * D2R) * dist;
    return plane(id, 'arrival', 'approach', pt(end, td - dist), end.hdg, alt, u);
  }
  if (s >= T.rollout[0] && s < T.rollout[1]) {
    const u = (s - T.rollout[0]) / (T.rollout[1] - T.rollout[0]);
    // decelerate: v0 = approach ground speed, ease-out to a stop at ~60% of the runway
    const stop = Math.min(end.length * 0.6, 1600);
    const along = td + (stop - 300) * (1 - (1 - u) * (1 - u));
    return plane(id, 'arrival', 'rollout', pt(end, along), end.hdg, 0, u);
  }
  if (s >= T.taxiIn[0] && s < T.taxiIn[1]) {
    const u = (s - T.taxiIn[0]) / (T.taxiIn[1] - T.taxiIn[0]);
    const stop = Math.min(end.length * 0.6, 1600);
    const turn = 90 * smooth(clamp01(u * 2));
    const p = pt(end, td + stop - 300 + 40 * u, 140 * smooth(u)); // turn off to the right onto a taxiway
    return plane(id, 'arrival', 'taxi', p, end.hdg + turn, 0, u, { fade: 1 - smooth(clamp01((u - 0.5) * 2)) });
  }
  return null;
}

/** The departing plane for cycle-local seconds s on take-off end `end`. */
export function departure(end, s, id = 'dep') {
  const rotateAt = Math.min(1600, end.length * 0.7);
  if (s >= T.lineup[0] && s < T.lineup[1]) {
    const u = (s - T.lineup[0]) / (T.lineup[1] - T.lineup[0]);
    const turn = -90 * (1 - smooth(u)); // swings onto the centreline from the right-side taxiway
    return plane(id, 'departure', 'lineup', pt(end, 60, 60 * (1 - smooth(u))), end.hdg + turn, 0, u, { fade: smooth(clamp01(u * 2)) });
  }
  if (s >= T.roll[0] && s < T.roll[1]) {
    const u = (s - T.roll[0]) / (T.roll[1] - T.roll[0]);
    return plane(id, 'departure', 'roll', pt(end, 60 + (rotateAt - 60) * u * u), end.hdg, 0, u);
  }
  if (s >= T.climb[0] && s < T.climb[1]) {
    const u = (s - T.climb[0]) / (T.climb[1] - T.climb[0]);
    // ground speed at rotation = 2·(rotateAt-60)/rollSeconds; keep accelerating gently
    const v0 = 2 * (rotateAt - 60) / (T.roll[1] - T.roll[0]);
    const Tc = T.climb[1] - T.climb[0], secs = u * Tc;
    const acc = Math.max(0, 2 * (DEPART_M - v0 * Tc) / (Tc * Tc));
    const dist = Math.min(DEPART_M, v0 * secs + 0.5 * acc * secs * secs);
    const alt = Math.tan(CLIMB_DEG * D2R) * dist;
    return plane(id, 'departure', 'climb', pt(end, rotateAt + dist), end.hdg, alt, u, { fade: 1 - smooth(clamp01((u - 0.8) * 5)) });
  }
  return null;
}

/** Visible planes at wall-clock time t (ms). Deterministic for a given airport + t. */
export function planesAt(airport, t) {
  const end = activeEnd(airport, t);
  if (!end) return [];
  const cycle = Math.floor(t / CYCLE_MS);
  const s = (t - cycle * CYCLE_MS) / 1000;
  const out = [];
  const a = arrival(end, s, `arr-${cycle}`); if (a) out.push(a);
  const d = departure(end, s, `dep-${cycle}`); if (d) out.push(d);
  return out;
}

/** Seconds until the next touchdown and next lift-off (handy for "plane landing!" phone texts). */
export function nextEvents(airport, t) {
  const cycle = Math.floor(t / CYCLE_MS), s = (t - cycle * CYCLE_MS) / 1000;
  const until = (x) => (x > s ? x - s : x + CYCLE_MS / 1000 - s);
  return { touchdownIn: until(T.rollout[0]), liftoffIn: until(T.climb[0]), runway: activeEnd(airport, t)?.id ?? null };
}

/** Polyline of the approach (ground track) for drawing a dotted glide-path guide: [x0,y0,x1,y1]. */
export function approachLine(end) { const a = pt(end, end.threshold + 300 - APPROACH_M), b = pt(end, end.threshold + 300); return [a.x, a.y, b.x, b.y]; }
export function departureLine(end) { const r = Math.min(1600, end.length * 0.7); const a = pt(end, r), b = pt(end, r + DEPART_M); return [a.x, a.y, b.x, b.y]; }
