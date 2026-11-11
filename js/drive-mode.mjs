/**
 * “Drive it yourself” — optional arcade takeover of one delivery car.
 * Auto-drive stays the default. Forgiving: auto-steer snaps to the lane, gentle accel,
 * no fail states, auto-reset onto the road if you wander off. Manual deliveries pay +50%,
 * plus a tip if you beat the ETA. Idle earnings and other cars are untouched.
 */
import { nearestNode } from './graph.mjs';
import { rightNormal, laneOffset, lanesFor } from './roads.mjs';
import { flavorLines } from './buffalo-flavor.mjs';
import { inFlipsQuietZone } from './flips-corner.mjs';

export const DRIVE_PAY_MUL = 1.5;
export const FAST_TIP_FRAC = 0.25;
export const ACCEL = 14;
export const BRAKE = 22;
export const COAST = 6;
export const MAX_SPEED = 26; // ~58 mph, arcade-gentle
export const OFFROAD_MUL = 0.38;
export const RESET_AFTER_S = 2.2;
export const ARRIVE_M = 14;
export const ASSIST = 0.88;
export const HIT_PAD = 4;

export const SHOUTS = Object.freeze([
  'Go Bills!',
  'Watch the wings!',
  'I was walkin’ here!',
  'Whoa, the map is so colorful!',
  'That’s a Chiavetta’s shirt!',
  'Slow down, it’s Delaware!',
  'My fries! MY FRIES!',
  'Is that legal in New York??',
]);
export function driveShouts() {
  const extra = flavorLines('pedestrianShout');
  const seen = new Set(SHOUTS);
  return extra.length ? SHOUTS.concat(extra.filter((s) => !seen.has(s))) : SHOUTS.slice();
}

export const BUMP_LINES = Object.freeze([
  'Honk! Sorry, thought you were a pothole.',
  'Bumper tap. Nobody died. Deb is proud.',
  'They waved. It was not a friendly wave.',
  'Fender kiss. The other guy offered a beef on weck.',
]);

const hypot = Math.hypot;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

export function canDrive(car) {
  if (!car || car.status !== 'ok' || car.disabled) return false;
  if (car.status === 'servicing' || car.status === 'impounded' || car.status === 'totaled') return false;
  const st = car.st;
  return st === 'toPick' || st === 'toDrop' || st === 'wait' || st === 'dropWait' || !!car.trip;
}

export function driveIntroText() {
  return 'Deb from dispatch. New button: Drive it yourself. It’s like a video game, except the video game is also your job. Arrow keys or WASD, or just tap GAS and we steer for you. Honk is the funny button. You cannot fail. If you get lost the car finds the road like a guilty golden retriever. Pay is +50% and a tip if you’re fast. The regular drivers will keep hustling while you joyride. Please do not launch off the Skyway. We checked: you can’t.';
}

function projectOnEdge(map, ei, x, y) {
  const e = map.edges[ei]; if (!e) return null;
  const A = map.nodes[e.a], B = map.nodes[e.b];
  const dx = B.x - A.x, dy = B.y - A.y, L = hypot(dx, dy) || 1;
  const t = clamp(((x - A.x) * dx + (y - A.y) * dy) / (L * L), 0, 1);
  const px = A.x + dx * t, py = A.y + dy * t;
  return { ei, t, x: px, y: py, dist: hypot(x - px, y - py), heading: Math.atan2(dy, dx), L, e };
}

export function nearestRoad(map, x, y, edgeIds) {
  const ids = edgeIds || map.edges.map((_, i) => i);
  let best = null;
  for (const i of ids) {
    const p = projectOnEdge(map, i, x, y);
    if (p && (!best || p.dist < best.dist)) best = p;
  }
  return best;
}

export function startDrive(car, now, map) {
  const dest = destNode(car);
  return {
    carId: car.id,
    at: now,
    x: car.x, y: car.y, ang: car.ang || 0, v: 0,
    steer: 0, assistAng: car.ang || 0,
    offRoadT: 0, onRoad: true,
    honks: 0, bumps: 0, shouts: [], skids: [], pops: [],
    wobble: 0, brakeSqueak: 0,
    oneTap: true, // default: easy
    dest,
    expectedAt: car.trip?.expectedAt || (now + 120000),
    startAt: now,
    startDist: dest != null && map ? hypot(car.x - map.nodes[dest].x, car.y - map.nodes[dest].y) : 400,
    arrived: false,
    finished: false,
  };
}

function destNode(car) {
  if (car.st === 'toPick' || car.st === 'wait') return car.pickNode ?? car.trip?.pickNode;
  return car.dropNode ?? car.trip?.dropNode;
}

/**
 * Arcade step. input: { throttle 0..1, brake 0..1, steer -1..1, honk, oneTap? }
 * traffic: [{x,y,ang,len,wid,id}]  pedestrians: [{x,y,id,dived?}]
 * Returns events the game can toast / sfx.
 */
export function stepDrive(D, input, dt, map, opts = {}) {
  const events = [];
  const h = clamp(dt || 0, 0, 0.1);
  if (input.oneTap != null) D.oneTap = !!input.oneTap;
  const road = nearestRoad(map, D.x, D.y, opts.edgeIds);
  const onRoad = !!(road && road.dist < 14);
  D.onRoad = onRoad;
  D.offRoadT = onRoad ? 0 : (D.offRoadT || 0) + h;

  // Auto-steer: face along the road, preferring the heading toward the dest.
  let want = D.ang;
  if (road) {
    const dest = opts.destNode;
    let head = road.heading;
    if (dest != null && map.nodes[dest]) {
      const tx = map.nodes[dest].x - D.x, ty = map.nodes[dest].y - D.y;
      const along = Math.cos(head) * tx + Math.sin(head) * ty;
      if (along < 0) head += Math.PI;
    }
    want = head;
  }
  const playerSteer = D.oneTap ? 0 : (input.steer || 0);
  want = want + playerSteer * 0.85;
  const assist = D.oneTap ? 1 : ASSIST;
  D.ang = D.ang + wrap(want - D.ang) * clamp(assist * h * 6, 0, 1);
  D.ang += playerSteer * h * 1.4;
  D.steer = playerSteer;

  const throttle = D.oneTap ? Math.max(input.throttle || 0, input.gasHold ? 1 : 0) : (input.throttle || 0);
  const braking = input.brake || 0;
  const cap = (onRoad ? MAX_SPEED : MAX_SPEED * OFFROAD_MUL) * (opts.speedMul || 1);
  if (braking > 0.15) {
    D.v = Math.max(0, D.v - BRAKE * braking * h);
    if (D.v > 6) { D.brakeSqueak = 1; events.push({ kind: 'squeak' }); }
  } else if (throttle > 0.05) {
    D.v = Math.min(cap, D.v + ACCEL * throttle * h);
  } else {
    D.v = Math.max(0, D.v - COAST * h);
  }
  if (!onRoad) D.v = Math.min(D.v, cap);

  // Auto-reset onto the nearest road — never stuck, never a fail.
  if (!onRoad && D.offRoadT > RESET_AFTER_S && road) {
    D.x = road.x; D.y = road.y; D.ang = want; D.v = Math.min(D.v, 8); D.offRoadT = 0;
    events.push({ kind: 'reset', text: 'GPS: I got you. Back on the asphalt, hero.' });
  }

  D.x += Math.cos(D.ang) * D.v * h;
  D.y += Math.sin(D.ang) * D.v * h;
  D.wobble = Math.sin((opts.clock || 0) / 90) * (0.08 + Math.min(0.18, D.v / 80));
  if (Math.abs(playerSteer) > 0.55 && D.v > 10 && onRoad) {
    D.skids.push({ x: D.x, y: D.y, ang: D.ang, t: 0 });
  }
  D.skids = (D.skids || []).filter((s) => (s.t += h) < 1.6).slice(-40);

  if (input.honk) {
    D.honks++;
    events.push({ kind: 'honk', text: 'HONK HONK — a little too proud of that one.' });
  }

  // Funny bumps: never a crash, never a fail, just a bounce + line.
  for (const o of opts.traffic || []) {
    const d = hypot(o.x - D.x, o.y - D.y);
    const need = HIT_PAD + (o.len || 12) * 0.35;
    if (d < need && D.v > 2) {
      const away = Math.atan2(D.y - o.y, D.x - o.x);
      D.x += Math.cos(away) * 3; D.y += Math.sin(away) * 3;
      D.v *= 0.55;
      D.bumps++;
      events.push({ kind: 'bump', text: BUMP_LINES[(D.bumps - 1) % BUMP_LINES.length] });
    }
  }
  for (const p of opts.pedestrians || []) {
    if (p.dived) continue;
    const d = hypot(p.x - D.x, p.y - D.y);
    if (d < 12) {
      p.dived = true;
      p.diveAng = Math.atan2(p.y - D.y, p.x - D.x);
      const shouts = driveShouts();
      const line = shouts[(p.id + D.honks) % shouts.length];
      D.shouts.push({ text: line, x: p.x, y: p.y, t: 0 });
      events.push({ kind: 'shout', text: line, ped: p });
    }
  }
  D.shouts = (D.shouts || []).filter((s) => (s.t += h) < 1.8);

  // Arrival: close enough to the current stop.
  if (!D.arrived && opts.destNode != null && map.nodes[opts.destNode]) {
    const n = map.nodes[opts.destNode];
    if (hypot(D.x - n.x, D.y - n.y) < ARRIVE_M) {
      D.arrived = true; D.v = 0;
      events.push({ kind: 'arrive' });
    }
  }
  return events;
}

export function manualPayout(baseAmount, drive, now) {
  const pay = Math.max(0, baseAmount) * DRIVE_PAY_MUL;
  const fast = !!(drive && now && drive.expectedAt && now <= drive.expectedAt);
  const tip = fast ? Math.round(pay * FAST_TIP_FRAC) : 0;
  return { amount: pay + tip, bonus: pay - baseAmount, tip, fast, mul: DRIVE_PAY_MUL };
}

/** Sync a live car’s pose from the drive state (does not touch trip logic). */
export function applyDrivePose(car, D) {
  car.x = D.x; car.y = D.y; car.ang = D.ang + (D.wobble || 0);
  car.node = car.node; // unchanged until we arrive
}

export function seedPedestrians(map, x, y, n = 6, edgeIds = []) {
  const out = [];
  const road = nearestRoad(map, x, y, edgeIds);
  if (!road) return out;
  for (let i = 0; i < n; i++) {
    const e = map.edges[(edgeIds[i * 3] ?? road.ei)];
    if (!e) continue;
    const A = map.nodes[e.a], B = map.nodes[e.b];
    const t = (i + 1) / (n + 1);
    const px = A.x + (B.x - A.x) * t, py = A.y + (B.y - A.y) * t;
    const nrm = rightNormal(A.x, A.y, B.x, B.y);
    const side = i % 2 ? 1 : -1;
    const x = px + nrm.x * 10 * side, y = py + nrm.y * 10 * side;
    if (inFlipsQuietZone(map, x, y, 6)) continue;
    out.push({ id: i + 1, x, y, dived: false });
  }
  return out;
}

export function lanePoseOnRoad(map, road, dir = 1, lane = 0) {
  if (!road) return null;
  const e = road.e, A = map.nodes[e.a], B = map.nodes[e.b];
  const nrm = rightNormal(A.x, A.y, B.x, B.y);
  const n = lanesFor(e, dir) || lanesFor(e, -dir) || 1;
  const off = laneOffset(e, lanesFor(e, dir) ? dir : -dir, Math.min(lane, n - 1));
  return { x: road.x + nrm.x * off, y: road.y + nrm.y * off };
}
