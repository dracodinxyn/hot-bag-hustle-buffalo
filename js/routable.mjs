/**
 * Driveable-city index: largest one-way-aware SCC, local-road drop/pickup
 * candidates, and trip planners that never fall back to HQ.
 *
 * Generic over MAP.nodes / MAP.edges so a bigger future pack (Clarence,
 * North Tonawanda, the airport) works without code changes. Build is linear
 * in nodes+edges and is budgeted at <1s for ~250k nodes. If a pack ever
 * exceeds that, precompute `{comp, main, dropNodes}` in the pack tool and
 * pass it as `installRoutable(map, {precomputed})` — do not bake it into
 * the shipped JSON (indices must stay append-only and the stitch test
 * expects an unchanged pack).
 */
import { buildAdjacency, strongComponents, astar, nearestNode, ASTAR_LONG } from './graph.mjs';
import { buildNodeGrid, nodesInAABB, NODE_CELL } from './spatial.mjs';
import { placeHeadquarters } from './map-hq.mjs';
import { placeFlipsCorner } from './flips-corner.mjs';

/** Streets a customer can reasonably be picked up or dropped on. */
export const LOCAL_HW = Object.freeze(new Set([
  'residential', 'living_street', 'unclassified', 'tertiary', 'secondary', 'service',
]));

/** Never used as a drop/pickup — freeways, ramps, and their links. */
export const HIGHWAY_HW = Object.freeze(new Set([
  'motorway', 'trunk', 'motorway_link', 'trunk_link',
  'primary_link', 'secondary_link', 'tertiary_link',
]));

export const FOOD_CATS = Object.freeze(new Set(['food', 'cafe', 'grocery']));
export const DROP_MIN_M = 80;
export const DROP_MAX_M = 1200;
/** Widen the band if the first annulus is empty; never fall back to HQ. */
export const DROP_BANDS = Object.freeze([
  [80, 1200],
  [80, 2000],
  [80, 4000],
  [40, 8000],
  [1, Infinity],
]);

export function isLocalHw(hw) {
  return LOCAL_HW.has(hw || 'residential');
}

/** A node is "on a local road" if any incident edge (ignore oneway) is local. */
export function markLocalNodes(map) {
  const local = new Uint8Array(map.nodes.length);
  const edges = map.edges;
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    if (isLocalHw(e.hw)) { local[e.a] = 1; local[e.b] = 1; }
  }
  return local;
}

export function foodKey(p) {
  return p ? `${p.c || ''}:${p.x},${p.y}` : '';
}

/**
 * Install SCC + spatial drop index + snapped HQ / rival / POI nodes on `map`.
 * Idempotent. Places HQ from the First Ward lat/lon constant (never City Hall)
 * and snaps rival / POIs onto the main SCC.
 */
export function installRoutable(map, opts = {}) {
  if (!map || (map.routable && map.routable.nNodes === map.nodes.length && !opts.force)) {
    if (map && !map.flips) placeFlipsCorner(map);
    return map?.routable;
  }
  const t0 = now();
  const adj = opts.adj || map.adj || buildAdjacency(map);
  map.adj = adj;
  const tAdj = now();
  const scc = opts.precomputed?.comp
    ? {
      comp: opts.precomputed.comp,
      main: opts.precomputed.main,
      n: opts.precomputed.n,
      mainSize: opts.precomputed.mainSize,
      sizes: opts.precomputed.sizes,
      ms: 0,
    }
    : strongComponents(adj);
  const tScc = now();
  const inMain = new Uint8Array(map.nodes.length);
  const isLocal = opts.precomputed?.isLocal || markLocalNodes(map);
  const isDrop = new Uint8Array(map.nodes.length);
  const dropNodes = opts.precomputed?.dropNodes ? opts.precomputed.dropNodes.slice() : [];
  if (!opts.precomputed?.dropNodes) {
    for (let i = 0; i < map.nodes.length; i++) {
      if (scc.comp[i] === scc.main) inMain[i] = 1;
      if (inMain[i] && isLocal[i]) { isDrop[i] = 1; dropNodes.push(i); }
    }
  } else {
    for (let i = 0; i < map.nodes.length; i++) if (scc.comp[i] === scc.main) inMain[i] = 1;
    for (const i of dropNodes) isDrop[i] = 1;
  }
  const nodeGrid = buildNodeGrid(map);
  const dropGrid = buildNodeGrid(map, { ok: (i) => isDrop[i] });
  map.nodeGrid = nodeGrid;

  const rawHq = map.hq;
  const rawRival = map.rival;
  const R = {
    nNodes: map.nodes.length,
    nEdges: map.edges.length,
    scc,
    inMain,
    isLocal,
    isDrop,
    dropNodes,
    nodeGrid,
    dropGrid,
    rawHq,
    rawRival,
    towCount: 0,
    buildMs: 0,
    adjMs: tAdj - t0,
    sccMs: scc.ms != null ? scc.ms : (tScc - tAdj),
  };
  map.routable = R;

  // HQ: snap the Old First Ward garage pin (lat/lon constant). Never leave it at City Hall.
  // Rival / POIs: snap onto the main SCC if the pack placed them outside it.
  placeHeadquarters(map);
  if (Number.isInteger(map.rival) && inMain[map.rival] !== 1) {
    map.rival = nearestNode(map, map.nodes[rawRival].x, map.nodes[rawRival].y, { main: true });
  }
  R.hq = map.hq;
  R.packHq = map.packHq;
  R.rival = map.rival;
  // Rebuild the drop grid if HQ was stripped from the candidate set.
  if (R.dropNodes.length !== dropNodes.length) {
    R.dropGrid = buildNodeGrid(map, { ok: (i) => R.isDrop[i] });
  }

  const food = [];
  for (const p of map.pois || []) {
    const local = nearestNode(map, p.x, p.y, { filter: 'drop' });
    const sccHit = nearestNode(map, p.x, p.y, { main: true });
    p.node = Number.isInteger(local) ? local : sccHit;
    p.sccNode = sccHit;
    if (FOOD_CATS.has(p.c)) food.push(p);
  }
  R.food = food;
  R.buildMs = now() - t0;
  placeFlipsCorner(map);
  return R;
}

function now() { return typeof performance !== 'undefined' ? performance.now() : Date.now(); }

function collectDrops(map, x, y, minD, maxD, exclude) {
  const R = map.routable;
  const cap = Number.isFinite(maxD) ? maxD : 20000;
  const ids = nodesInAABB(R.dropGrid, map, x - cap, y - cap, x + cap, y + cap);
  const out = [];
  const min2 = minD * minD, max2 = cap * cap;
  for (const i of ids) {
    if (exclude && exclude.has(i)) continue;
    if (!R.isDrop[i]) continue;
    const n = map.nodes[i];
    const d2 = (n.x - x) * (n.x - x) + (n.y - y) * (n.y - y);
    if (d2 >= min2 && d2 <= max2) out.push(i);
  }
  return out;
}

/**
 * Pick a random valid drop/pickup node in a distance band from (x,y).
 * Widens the band if the annulus is empty. Never falls back to HQ.
 */
export function randomDropNode(map, nearX, nearY, opts = {}) {
  const R = map.routable || installRoutable(map);
  const rnd = opts.rnd || Math.random;
  const exclude = opts.exclude instanceof Set ? opts.exclude : new Set(opts.exclude || []);
  if (Number.isInteger(map.hq)) exclude.add(map.hq);
  if (Number.isInteger(opts.from)) exclude.add(opts.from);
  const bands = opts.bands || DROP_BANDS;
  const min0 = opts.minD, max0 = opts.maxD;
  const use = (min0 != null || max0 != null)
    ? [[min0 ?? DROP_MIN_M, max0 ?? DROP_MAX_M], ...bands.slice(1)]
    : bands;
  for (const [minD, maxD] of use) {
    const cand = collectDrops(map, nearX, nearY, minD, maxD, exclude);
    if (cand.length) return cand[(rnd() * cand.length) | 0];
  }
  // Last resort: any valid drop that isn't excluded. Still never HQ (excluded).
  const all = R.dropNodes;
  if (all.length) {
    const start = (rnd() * all.length) | 0;
    for (let k = 0; k < all.length; k++) {
      const ni = all[(start + k) % all.length];
      if (!exclude.has(ni)) return ni;
    }
    return all[start];
  }
  // Map with zero local SCC nodes — shouldn't happen. Geometric nearest in main SCC.
  return nearestNode(map, nearX, nearY, { main: true });
}

/**
 * Weighted-random store among the nearest `k` category-appropriate POIs.
 * Skips `avoid` (last store this car used) when any alternative exists.
 */
export function pickFoodNear(foods, x, y, opts = {}) {
  const list = foods || [];
  if (!list.length) return null;
  const k = opts.k ?? 8;
  const rnd = opts.rnd || Math.random;
  const avoid = opts.avoid || null;
  const cats = opts.cats || null;
  const scored = [];
  for (const p of list) {
    if (cats && !cats.has(p.c)) continue;
    scored.push({ p, d: Math.hypot(p.x - x, p.y - y) });
  }
  if (!scored.length) return null;
  scored.sort((a, b) => a.d - b.d);
  let pool = scored.slice(0, Math.max(1, k));
  if (avoid != null) {
    const filtered = pool.filter((s) => foodKey(s.p) !== avoid);
    if (filtered.length) pool = filtered;
  }
  let sum = 0;
  const w = pool.map((s) => { const v = 1 / (s.d + 80); sum += v; return v; });
  let r = rnd() * sum;
  for (let i = 0; i < pool.length; i++) { r -= w[i]; if (r <= 0) return pool[i].p; }
  return pool[0].p;
}

export function poiNode(map, poi) {
  if (Number.isInteger(poi?.node)) return poi.node;
  return nearestNode(map, poi.x, poi.y, { filter: 'drop' });
}

/** If a car is sitting outside the main SCC, snap it onto the nearest main-SCC node. */
export function snapToMain(map, nodeOrX, y) {
  const R = map.routable || installRoutable(map);
  if (y == null && Number.isInteger(nodeOrX)) {
    if (R.inMain[nodeOrX]) return nodeOrX;
    const n = map.nodes[nodeOrX];
    return nearestNode(map, n.x, n.y, { main: true });
  }
  return nearestNode(map, nodeOrX, y, { main: true });
}

/**
 * Plan pick + drop for a food (or passenger) trip. Endpoints are always in
 * the main SCC and on a local road, and the drop is never HQ.
 */
export function planEndpoints(map, from, opts = {}) {
  const R = map.routable || installRoutable(map);
  const rnd = opts.rnd || Math.random;
  const x = from.x, y = from.y;
  const passenger = !!opts.passenger;
  let pick, drop, food = null;
  if (passenger) {
    pick = randomDropNode(map, x, y, { rnd, from: from.node });
    drop = randomDropNode(map, map.nodes[pick].x, map.nodes[pick].y, { rnd, from: pick, exclude: [pick] });
  } else {
    food = pickFoodNear(opts.foods || R.food, x, y, { rnd, avoid: opts.avoid, k: opts.k ?? 8, cats: opts.cats });
    pick = food ? poiNode(map, food) : randomDropNode(map, x, y, { rnd });
    if (opts.rookieDrop != null) drop = opts.rookieDrop;
    else {
      const src = map.nodes[pick];
      drop = randomDropNode(map, src.x, src.y, { rnd, from: pick, exclude: [pick], minD: opts.minD, maxD: opts.maxD });
    }
  }
  return { pick, drop, food, lastStore: food ? foodKey(food) : opts.avoid || null };
}

/** Cache-friendly A* from pick to drop (no live congestion — geometry only). */
export function pickupDropPath(map, pick, drop, adj = map.adj, opts = {}) {
  return astar(map, adj || buildAdjacency(map), pick, drop, { maxExpanded: opts.maxExpanded || ASTAR_LONG });
}

/**
 * Fleet sim used by the 'no stuck cars' test: cars plan trips and follow
 * cached A* paths at a constant speed. Counts tows (A* failures) and any
 * stretch of idle/unrouted time longer than `idleLimit` seconds.
 */
export function simulateFleet(map, opts = {}) {
  const R = map.routable || installRoutable(map);
  const adj = map.adj || buildAdjacency(map);
  const nCars = opts.cars ?? 8;
  const hours = opts.hours ?? 2;
  const speed = opts.speed ?? 16; // m/s, arcade
  const dt = opts.dt ?? 5;
  const idleLimit = opts.idleLimit ?? 120;
  const rnd = opts.rnd || Math.random;
  const hq = map.nodes[map.hq];
  const cars = Array.from({ length: nCars }, (_, i) => ({
    id: i, x: hq.x, y: hq.y, node: map.hq, st: 'idle', idle: 0,
    lastStore: null, path: null, pathI: 0, trips: 0, maxIdle: 0,
  }));
  let tows = 0, stuckEvents = 0, routed = 0, plans = 0;
  const steps = Math.ceil(hours * 3600 / dt);
  for (let s = 0; s < steps; s++) {
    for (const c of cars) {
      if (c.st === 'idle') {
        const plan = planEndpoints(map, c, { rnd, avoid: c.lastStore, passenger: c.id % 5 === 0 });
        plans++;
        const from = snapToMain(map, c.node);
        const r1 = astar(map, adj, from, plan.pick, { maxExpanded: ASTAR_LONG });
        const r2 = pickupDropPath(map, plan.pick, plan.drop, adj);
        if (!r1 || !r2) {
          tows++;
          R.towCount++;
          c.node = map.hq; c.x = hq.x; c.y = hq.y;
          c.idle += dt;
          c.maxIdle = Math.max(c.maxIdle, c.idle);
          if (c.idle > idleLimit) stuckEvents++;
          continue;
        }
        const path = r1.path[r1.path.length - 1] === r2.path[0] ? r1.path.concat(r2.path.slice(1)) : r1.path.concat(r2.path);
        c.path = path; c.pathI = 0; c.st = 'drive'; c.idle = 0;
        c.lastStore = plan.lastStore; c.drop = plan.drop; c.pick = plan.pick;
        routed++;
      } else {
        let remain = speed * dt;
        while (remain > 0 && c.pathI < c.path.length - 1) {
          const a = map.nodes[c.path[c.pathI]], b = map.nodes[c.path[c.pathI + 1]];
          const dx = b.x - c.x, dy = b.y - c.y, L = Math.hypot(dx, dy);
          if (L <= remain || L < 1e-6) { c.x = b.x; c.y = b.y; c.node = c.path[++c.pathI]; remain -= L; }
          else { c.x += dx / L * remain; c.y += dy / L * remain; remain = 0; }
        }
        if (c.pathI >= c.path.length - 1) {
          c.st = 'idle'; c.trips++; c.node = c.path[c.path.length - 1];
          c.x = map.nodes[c.node].x; c.y = map.nodes[c.node].y;
        }
      }
    }
  }
  const stuck = cars.filter((c) => c.maxIdle > idleLimit).length;
  return {
    cars: nCars, hours, steps, plans, routed, trips: cars.reduce((s, c) => s + c.trips, 0),
    tows, stuck, stuckEvents, maxIdle: Math.max(0, ...cars.map((c) => c.maxIdle)),
    towCount: R.towCount,
  };
}

/** Legacy 40-sample drop (for before/after numbers in tests). Falls back to HQ. */
export function legacyRandomDropNode(map, nearX, nearY, rnd = Math.random) {
  let best = map.hq, bd = Infinity;
  const N = map.nodes.length;
  for (let i = 0; i < 40; i++) {
    const ni = (rnd() * N) | 0;
    const n = map.nodes[ni];
    const d = Math.hypot(n.x - nearX, n.y - nearY);
    if (d > 80 && d < 1200 && d < bd) { bd = d; best = ni; }
  }
  return best;
}
