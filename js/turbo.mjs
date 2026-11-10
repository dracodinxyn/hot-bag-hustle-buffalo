/**
 * Driving time scale. BASE: 1 real minute = 2 minutes of driving simulation
 * (road travel + pickup/dropoff waits). Wall-clock systems — NY shifts/sleep,
 * rush-hour profiles, Bills windows, sidequest deadlines, stash cap, boosts —
 * stay on the real clock. Pay per trip is unchanged (no double-pay); you simply
 * finish trips sooner.
 *
 * Turbo boosters multiply DRIVING SPEED on top of the 2× base (not cash).
 * Only the highest active booster applies (no stacking). They expire on the wall
 * clock, so reload/offline catch-up uses exact [from, until) windows.
 */
export const BASE_SPEED_SCALE = 2;
export const TURBO_V = 1;

const D = (id, mult, ms, name) => Object.freeze({ id, mult, ms, name });
export const TURBOS = Object.freeze({
  'x5-1h': D('x5-1h', 5, 3600e3, 'Turbo ×5 · 1 hour'),
  'x10-1h': D('x10-1h', 10, 3600e3, 'Turbo ×10 · 1 hour'),
  'x25-1h': D('x25-1h', 25, 3600e3, 'Turbo ×25 · 1 hour'),
  'x5-24h': D('x5-24h', 5, 86400e3, 'Turbo ×5 · 24 hours'),
  'x10-24h': D('x10-24h', 10, 86400e3, 'Turbo ×10 · 24 hours'),
  'x25-24h': D('x25-24h', 25, 86400e3, 'Turbo ×25 · 24 hours'),
});
/** Hot Token prices for direct purchase in the Token Shop. */
export const TURBO_TOKEN_PRICE = Object.freeze({ 'x5-1h': 15, 'x10-1h': 35, 'x25-1h': 80, 'x5-24h': 150, 'x10-24h': 320, 'x25-24h': 700 });

export const TURBO_REACTIONS = Object.freeze([
  'Boss, my eyebrows just left the car.',
  'Boss, I can see sounds now.',
  'Boss, the customer received the wings before I picked them up. Time is broken.',
  'Boss, I passed a pigeon and it filed a report.',
  'Boss, my cheeks are doing the dog-out-the-window thing.',
  'Boss, I went through a yellow light so fast it turned green out of respect.',
  'Boss, the GPS said “recalculating” and then just started crying.',
  'BEEP. BOOP. UNIT-82B HAS ACHIEVED LUDICROUS. MEATBAGS BLURRED.',
]);

function valid(n) { return Number.isFinite(n) && n >= 0; }

export function ensureTurbo(S) {
  S.econ ||= {};
  if (!S.econ.turboInv || typeof S.econ.turboInv !== 'object') S.econ.turboInv = {};
  for (const k of Object.keys(S.econ.turboInv)) if (!TURBOS[k] || !(S.econ.turboInv[k] > 0)) delete S.econ.turboInv[k];
  if (!Array.isArray(S.econ.turbos)) S.econ.turbos = [];
  S.econ.turbos = S.econ.turbos.filter((t) => t && TURBOS[t.id] && valid(t.from) && valid(t.until) && t.until > t.from);
  return S.econ;
}

/** Highest turbo multiplier active at wall time t (1 if none). No stacking. */
export function turboMultAt(S, t) {
  let best = 1;
  for (const x of S?.econ?.turbos || []) if (t >= x.from && t < x.until && x.mult > best) best = x.mult;
  return best;
}
export function activeTurbo(S, t) {
  let best = null;
  for (const x of S?.econ?.turbos || []) if (t >= x.from && t < x.until && (!best || x.mult > best.mult)) best = x;
  return best;
}
/** Driving simulation seconds per real second at wall time t. */
export function speedScaleAt(S, t) { return BASE_SPEED_SCALE * turboMultAt(S, t); }

/** Wall-clock instants where the scale may change (for catch-up segmentation). */
export function turboBreakpoints(S) {
  const out = [];
  for (const x of S?.econ?.turbos || []) out.push(x.from, x.until);
  return out;
}

/** Exact simulation seconds between two wall times, honoring every turbo window. */
export function simSecondsBetween(S, from, to) {
  if (!(to > from)) return 0;
  const pts = [from, to, ...turboBreakpoints(S).filter((b) => b > from && b < to)].sort((a, b) => a - b);
  let sum = 0;
  for (let i = 0; i < pts.length - 1; i++) sum += (pts[i + 1] - pts[i]) / 1000 * speedScaleAt(S, pts[i]);
  return sum;
}

export function grantTurbo(S, id, n = 1) {
  if (!TURBOS[id] || !(n > 0)) return false;
  ensureTurbo(S);
  S.econ.turboInv[id] = (S.econ.turboInv[id] || 0) + Math.floor(n);
  return true;
}

/**
 * Activate an owned turbo at wall time `now`. If an equal-or-higher turbo is already
 * running the new one still runs on its own wall clock, but only the highest applies.
 */
export function activateTurbo(S, id, now) {
  const def = TURBOS[id];
  if (!def) return { ok: false, error: 'Unknown turbo.' };
  if (!valid(now)) return { ok: false, error: 'Invalid clock.' };
  ensureTurbo(S);
  if (!((S.econ.turboInv[id] || 0) > 0)) return { ok: false, error: 'You do not own that turbo.' };
  S.econ.turboInv[id]--;
  if (!S.econ.turboInv[id]) delete S.econ.turboInv[id];
  const t = { id, mult: def.mult, from: now, until: now + def.ms };
  S.econ.turbos.push(t);
  return { ok: true, def, turbo: t, effective: turboMultAt(S, now) };
}

/** Drop turbos that ended before `keepAfter` (call AFTER catch-up has consumed them). */
export function pruneTurbos(S, keepAfter) {
  if (!Array.isArray(S?.econ?.turbos)) return;
  S.econ.turbos = S.econ.turbos.filter((x) => x.until > keepAfter);
}
