/**
 * Rare, funny fender-benders (R8). Deterministic and offline-safe:
 *  - Ambient: rolled per (lane pair, 20 s wall window) only for a tight, moving follower,
 *    and gated by caps (1 active, 75 s cooldown, 10 per rolling hour). Visual only.
 *  - Fleet: rolled once per trip id; fixed distance into the trip; adds a wall-clock delay
 *    (persisted as a hold on the car, like a red light) and one Boss call-in. Never costs cash.
 */
import { hashSeed, pickSeeded } from './comedy.mjs';
import { isAiDriver } from './ai-driver.mjs';

export const CRASH_WINDOW_MS = 20000;
export const CRASH_P = 0.04;              // per eligible following pair per 20 s window
export const CRASH_COOLDOWN_MS = 120000;  // at most one every 2 min on screen
export const CRASH_MAX_PER_HOUR = 8;
export const CRASH_MAX_ACTIVE = 1;
export const CRASH_HOLD_MS = 9000;        // crashed cars sit still this long
export const RUBBERNECK_M = 60;           // nearby cars slow down
export const RUBBERNECK_MUL = 0.45;
export const FLEET_CRASH_P = 0.02;        // 1 in 50 trips
export const FLEET_CRASH_DELAY_MS = Object.freeze([45000, 120000]);

export const AMBIENT_CRASH_LINES = Object.freeze([
  'BONK. Two guys get out. Both say “you saw that, right?” to nobody.',
  'Fender-bender! Both drivers immediately call their cousin who “knows a guy.”',
  'Tap! A Bills flag survives. Morale: intact.',
  'Crunch. Insurance agents across Erie County sit up in bed.',
  'Minor bump. A pigeon files a witness statement.',
  'Bumper kiss! They exchange info and also a wing recipe.',
  'Ope. Two Buffalonians apologize to each other for 6 minutes.',
  'Clunk. The dent looks like Lake Erie. Kind of beautiful, honestly.',
  'Tiny wreck. One driver blames the snow. It is not snowing.',
  'Fender-bender. Somebody yells “GO BILLS” as an apology.',
]);
export const FLEET_CALLINS = Object.freeze([
  'Boss, small fender-bender. The other guy said it was my fault. I said it was Tuesday’s fault. We agreed on Tuesday.',
  'Boss, I tapped a minivan. Nobody hurt. The minivan had a “My Kid Is An Honor Student” sticker and now I feel judged.',
  'Boss, light bump on the way. Food’s fine. My dignity is in the cupholder.',
  'Boss, a guy backed into me at a light and then waved like WE were friends. Running a few minutes late.',
  'Boss, fender-bender. We exchanged insurance and also opinions about the Sabres. Back on the road soon.',
  'Boss, I got rear-ended by a snowplow. In November. On a sunny day. Don’t ask.',
]);
export const ROBOT_CALLINS = Object.freeze([
  'BOSS. MINOR COLLISION DETECTED. OTHER MEATBAG BLAMES ME. I HAVE THE DASHCAM. I HAVE ALWAYS HAD THE DASHCAM.',
  'BEEP. FENDER CONTACT 0.4 MPH. I HAVE FILED A COMPLAINT WITH THE OTHER CAR’S TOASTER.',
]);

/** Deterministic 0..1 roll. */
function fmix32(h) { h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return h >>> 0; }
export function roll(...k) { return fmix32(hashSeed(...k)) / 4294967296; } // FNV + avalanche: nearby ids/windows don't correlate

/** Ambient pair roll for wall time `now`. */
export function ambientCrashRoll(edge, dir, lane, followerId, leaderId, now) {
  const win = Math.floor(now / CRASH_WINDOW_MS);
  return roll('amb-crash', edge, dir, lane, followerId, leaderId, win) < CRASH_P;
}

export function crashLine(seed) { return pickSeeded(AMBIENT_CRASH_LINES, seed); }

/** Caps: returns true if a new ambient crash may start at `now`. */
export function crashAllowed(state, now) {
  const C = state.crash || (state.crash = { last: -Infinity, times: [] });
  C.times = C.times.filter((t) => now - t < 3600e3);
  const active = state.cars ? state.cars.filter((c) => c.crash && c.crash.until > now).length / 2 : 0;
  return now - C.last >= CRASH_COOLDOWN_MS && C.times.length < CRASH_MAX_PER_HOUR && active < CRASH_MAX_ACTIVE;
}
export function recordCrash(state, now) {
  const C = state.crash || (state.crash = { last: -Infinity, times: [] });
  C.last = now; C.times.push(now);
}

/** Fleet plan for a trip id: null (no crash) or {atM, delayMs}. Pure function of the id. */
export function fleetCrashPlan(tripId) {
  if (!tripId || roll('fleet-crash', tripId) >= FLEET_CRASH_P) return null;
  const [lo, hi] = FLEET_CRASH_DELAY_MS;
  return { atM: Math.round(150 + roll('fleet-crash-at', tripId) * 1100), delayMs: Math.round(lo + roll('fleet-crash-ms', tripId) * (hi - lo)) };
}

/** One Boss call-in for a fleet crash (idempotent per trip). Never touches cash. */
export function fleetCrashReport(S, { tripId, driver, at }) {
  if (!S || !tripId) return null;
  S.reports ||= { v: 1, seq: 0, items: [], nextAt: at, unread: 0 };
  S.reports.items ||= [];
  const id = 'crash-' + tripId;
  if (S.reports.items.some((r) => r.id === id)) return null;
  const robot = isAiDriver(driver?.personId);
  const text = pickSeeded(robot ? ROBOT_CALLINS : FLEET_CALLINS, hashSeed('fleet-crash-line', tripId));
  const rec = { id, at, kind: 'fender-bender', driverId: driver?.id ?? null, personId: driver?.personId ?? null, name: driver?.name || 'A driver', text, unread: true };
  S.reports.items.unshift(rec);
  S.reports.items = S.reports.items.slice(0, 50);
  S.reports.unread = (S.reports.unread || 0) + 1;
  return rec;
}
