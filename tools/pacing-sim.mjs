/**
 * First-session pacing simulation: BEFORE (prod 0.7.1 flow) vs AFTER (0.8.0 flow).
 * Uses the real Buffalo map + game road speeds for trip times. Player model: every tap costs
 * TAP_S seconds of reading/aiming; every menu (sheet) the player must open and scan costs MENU_S.
 * Signals/congestion are ignored, so trip times are slightly optimistic for BOTH builds
 * (the headless-browser runs in screens/pacing-browser.json are the real-clock check).
 */
import { readFileSync } from 'node:fs';
import { stitchMap } from '../js/map-load.mjs';
import { buildAdjacency, astar, nearestNode } from '../js/graph.mjs';
import { roadLimit } from '../js/clock-road.mjs';
import { MODELS, START_CASH } from '../js/economy.mjs';
import { nearbyDropNode, ROOKIE_TURBO, mergeFee } from '../js/flow.mjs';
import { mulberry32 } from '../js/police-quest.mjs';

export const TAP_S = 1.5, MENU_S = 3;
const PICKUP_WAIT_S = 20, DROP_WAIT_S = 10, BASE_SCALE = 2;

let _map = null;
export function loadMap() {
  if (_map) return _map;
  const part = (n) => JSON.parse(readFileSync(new URL(`../data/buffalo-map.part${n}.json`, import.meta.url)));
  const MAP = stitchMap(part(1), part(2));
  _map = { MAP, ADJ: buildAdjacency(MAP) };
  return _map;
}
function routeSimSeconds(MAP, ADJ, from, to, desired) {
  if (from === to) return 0;
  const r = astar(MAP, ADJ, from, to, { maxExpanded: 40000 });
  if (!r) return null;
  let s = 0;
  for (let i = 0; i < r.edges.length; i++) {
    const e = MAP.edges[r.edges[i]], dir = r.path[i] === e.b ? 'backward' : 'forward';
    s += e.l / Math.min(desired, roadLimit(e.ms, dir).mps);
  }
  return s;
}
function nearestFoodNode(MAP, x, y) {
  let best = null, bd = Infinity;
  for (const p of MAP.pois) { if (!['food', 'cafe', 'grocery'].includes(p.c)) continue; const d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = p; } }
  return nearestNode(MAP, best.x, best.y);
}
/** Same sampling as game.mjs randomDropNode (prod): 40 random nodes, nearest one 80–1200 m away. */
function randomDropNode(MAP, x, y, rnd) {
  let best = MAP.hq, bd = Infinity;
  for (let i = 0; i < 40; i++) { const ni = (rnd() * MAP.nodes.length) | 0, n = MAP.nodes[ni], d = Math.hypot(n.x - x, n.y - y); if (d > 80 && d < 1200 && d < bd) { bd = d; best = ni; } }
  return best;
}
/** Real seconds for one trip (start → pickup → wait → drop → wait) at a driving scale. */
export function tripRealSeconds({ start, pick, drop, scale, desired = MODELS[0][2] }) {
  const { MAP, ADJ } = loadMap();
  const a = routeSimSeconds(MAP, ADJ, start, pick, desired), b = routeSimSeconds(MAP, ADJ, pick, drop, desired);
  if (a == null || b == null) return null;
  return (a + PICKUP_WAIT_S + b + DROP_WAIT_S) / scale;
}

function median(xs) { const s = xs.filter(Number.isFinite).sort((p, q) => p - q); return s[Math.floor(s.length / 2)]; }

/**
 * BEFORE (prod 0.7.1): no car, $5,000. Clock in → Fleet → Buy Hatchback → Drivers → Hire.
 * The car starts at HQ; pickup = nearest restaurant; drop = random 80–1200 m (prod rule).
 * Car merging does not exist. Part merging needs two matching parts (drops 6%/delivery, or crates).
 */
export function simulateBefore({ seeds = 25 } = {}) {
  const { MAP } = loadMap();
  const hq = MAP.nodes[MAP.hq], pick = nearestFoodNode(MAP, hq.x, hq.y), P = MAP.nodes[pick];
  const taps = 5, menus = 2, setup = taps * TAP_S + menus * MENU_S;
  const trips = [];
  for (let s = 1; s <= seeds; s++) { const rnd = mulberry32(s * 7919); trips.push(tripRealSeconds({ start: MAP.hq, pick, drop: randomDropNode(MAP, P.x, P.y, rnd), scale: BASE_SCALE })); }
  const firstTrip = median(trips);
  // Upgrades sit at the bottom of the Fleet sheet under the car list; nothing points at them.
  const upgradeTaps = 2, upgradeAt = setup + upgradeTaps * TAP_S + MENU_S;
  // Part merge via map drops: Monte Carlo, 2 cars from minute one, each part tapped when it drops.
  const steady = trips.map((t) => t).filter(Number.isFinite);
  const partMergeTimes = [];
  for (let s = 1; s <= 400; s++) {
    const rnd = mulberry32(s * 104729); let t = setup + 2 * TAP_S + 2 * MENU_S; const have = new Map(); let done = null;
    for (let k = 0; k < 2000 && done == null; k++) {
      t += steady[k % steady.length] / 2; // two cars → a delivery every half-trip
      if (rnd() < 0.06) { const key = ((rnd() * 4) | 0) + ':' + (rnd() < 0.1 ? 1 : 0); have.set(key, (have.get(key) || 0) + 1); if (have.get(key) >= 2) done = t; }
    }
    partMergeTimes.push(done);
  }
  return {
    build: 'prod 0.7.1',
    firstDelivery: { seconds: +(setup + firstTrip).toFixed(1), taps, menus },
    firstUpgrade: { seconds: +upgradeAt.toFixed(1), taps: taps + upgradeTaps, menus: menus + 1, prompted: false },
    firstCarMerge: { seconds: null, note: 'car merging does not exist in prod' },
    firstPartMerge: { seconds: Math.round(median(partMergeTimes)), taps: 'Parts tab + 2 taps + a map tap per drop', note: 'median, map drops only (crates: ~3 crates ≈ $1.7K + 5 taps)' },
    tripSecondsMedian: +firstTrip.toFixed(1),
  };
}

/**
 * AFTER (0.8.0): Mom's Hatchback parked at the closest restaurant, $5,000.
 * Clock in → phone "Hire a driver" (1 tap, picks someone on shift) → Mom's energy drink ×5 for 5 min.
 * First 3 trips drop 80–350 m from the restaurant. Tutorial: Buy (1 tap) → Merge (1 tap) →
 * Buy (1 tap) → Hire (1 tap) → Billboards (1 tap). No menus needed.
 */
export function simulateAfter({ seeds = 25 } = {}) {
  const { MAP, ADJ } = loadMap();
  const hq = MAP.nodes[MAP.hq], pick = nearestFoodNode(MAP, hq.x, hq.y);
  const scale = BASE_SCALE * ROOKIE_TURBO.mult;
  const taps = 2, setup = taps * TAP_S;
  const trips = [];
  for (let s = 1; s <= seeds; s++) { const rnd = mulberry32(s * 7919); const drop = nearbyDropNode(MAP, ADJ, pick, { rnd }); trips.push(tripRealSeconds({ start: pick, pick, drop, scale })); }
  const firstTrip = median(trips);
  const firstDelivery = setup + firstTrip;
  const mergeAt = firstDelivery + 2 * TAP_S; // phone: Buy Hatchback, then Merge
  const upgradeAt = mergeAt + 3 * TAP_S; // phone: Buy, Hire, Billboards
  return {
    build: 'flow 0.8.0',
    firstDelivery: { seconds: +firstDelivery.toFixed(1), taps, menus: 0 },
    firstCarMerge: { seconds: +mergeAt.toFixed(1), taps: taps + 2, menus: 0, fee: mergeFee(0) },
    firstUpgrade: { seconds: +upgradeAt.toFixed(1), taps: taps + 5, menus: 0, prompted: true },
    firstPartMerge: { seconds: null, note: 'same drop/crate sources as before, now 1 tap (“Merge all matching parts”) once a pair exists' },
    tripSecondsMedian: +firstTrip.toFixed(1),
    startCash: START_CASH,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  console.log(JSON.stringify({ before: simulateBefore(), after: simulateAfter() }, null, 2));
}
