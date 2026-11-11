/**
 * Hot Bag Hustle metro ("bigmap", pack v3) loader. Pure ES module, no DOM.
 *
 *   const MAP = await loadBigMap({ base: './data/bigmap/' });   // core only (~0.9 MB gzip)
 *   await MAP.tiles.ensureView(minX, minY, maxX, maxY);         // lazy 2 km render tiles
 *   for (const t of MAP.tiles.visible(minX, minY, maxX, maxY)) drawBigmapTile(ctx, t, ...)
 *
 * MAP has the same shape the game already uses for the v2 Buffalo pack — nodes:[{x,y}],
 * edges:[{a,b,l,ow,al,hw,lf,lb,ct,r,n,br,tn,ly,lm,w,ms}], pois:[{x,y,c}], hq, rival, bounds,
 * origin, metersPerDeg, yDown — in the SAME projection (origin 42.915,-78.81), so old saved
 * x/y positions still land on the same street. Node/edge INDICES are new: use resolveSavedCar().
 *
 * Extras: zones, places, airport, overview, nodeFlags, nodeZone, dropNodes and
 * `precomputed` in the exact shape js/routable.mjs installRoutable(map, { precomputed }) takes.
 */
import { deltaDecode, rleDecode, sparseDecode, decodePath, DM, EDGE_FLAG, NODE_FLAG } from './bigmap-codec.mjs';

export const BIGMAP_FORMAT = 'hbh-bigmap';
export const DEFAULT_BASE = './data/bigmap/';

export function decodeCore(core) {
  if (!core || core.format !== BIGMAP_FORMAT || core.v !== 3) throw new Error('bigmap: not a v3 hbh-bigmap core');
  const N = core.nodes.n, E = core.edges.n;
  const X = deltaDecode(core.nodes.x), Y = deltaDecode(core.nodes.y);
  if (X.length !== N || Y.length !== N) throw new Error('bigmap: node arrays truncated');
  const nodes = new Array(N);
  for (let i = 0; i < N; i++) nodes[i] = { x: X[i] / DM, y: Y[i] / DM };
  const nodeFlags = rleDecode(core.nodes.f, N, Uint8Array);
  const nodeZone = rleDecode(core.nodes.z, N, Uint8Array);

  const A = deltaDecode(core.edges.a), D = core.edges.d;
  if (A.length !== E || D.length !== E) throw new Error('bigmap: edge arrays truncated');
  const HW = rleDecode(core.edges.hw, E, Uint8Array), F = rleDecode(core.edges.f, E, Uint8Array);
  const lanes = sparseDecode(core.edges.lanes, E), name = sparseDecode(core.edges.name, E), ref = sparseDecode(core.edges.ref, E);
  const ms = sparseDecode(core.edges.ms, E), layer = sparseDecode(core.edges.layer, E), width = sparseDecode(core.edges.width, E);
  const S = core.strings, hwT = core.hwTypes;
  const edges = new Array(E);
  for (let i = 0; i < E; i++) {
    const a = A[i], b = a + D[i], f = F[i];
    const pa = nodes[a], pb = nodes[b];
    const e = { a, b, l: Math.round(Math.hypot(pa.x - pb.x, pa.y - pb.y) * 10) / 10, ow: f & EDGE_FLAG.OW_FWD ? 1 : f & EDGE_FLAG.OW_REV ? -1 : 0, al: f & EDGE_FLAG.ALLEY ? 1 : 0, hw: hwT[HW[i]] };
    if (f & EDGE_FLAG.LANES) { e.lf = lanes[i] >> 4; e.lb = lanes[i] & 15; }
    if (f & EDGE_FLAG.CENTRE) e.ct = 1;
    if (name[i]) e.n = S.names[name[i] - 1];
    if (ref[i]) e.r = S.refs[ref[i] - 1];
    if (f & EDGE_FLAG.BRIDGE) e.br = 1;
    if (f & EDGE_FLAG.TUNNEL) e.tn = 1;
    if (layer[i]) e.ly = layer[i];
    if (f & EDGE_FLAG.NO_MARK) e.lm = 0;
    if (width[i]) e.w = width[i] / 10;
    if (ms[i]) e.ms = S.ms[ms[i] - 1];
    edges[i] = e;
  }

  const P = core.pois, PX = deltaDecode(P.x), PY = deltaDecode(P.y);
  const pois = new Array(P.n);
  for (let i = 0; i < P.n; i++) pois[i] = { x: PX[i] / DM, y: PY[i] / DM, c: core.poiCats[P.c[i]], node: P.node[i], sccNode: P.scc[i], zone: P.zone[i] };

  // routable.mjs precomputed shape; non-main components are collapsed into comp 1 (only comp===main is used there).
  const comp = new Int32Array(N), isLocal = new Uint8Array(N), dropNodes = [];
  let mainSize = 0;
  for (let i = 0; i < N; i++) {
    const f = nodeFlags[i];
    if (f & NODE_FLAG.MAIN) mainSize++; else comp[i] = 1;
    if (f & NODE_FLAG.LOCAL) isLocal[i] = 1;
    if (f & NODE_FLAG.DROP) dropNodes.push(i);
  }
  const precomputed = { comp, main: 0, n: mainSize === N ? 1 : 2, mainSize, sizes: mainSize === N ? [N] : [mainSize, N - mainSize], isLocal, dropNodes };

  const map = {
    v: 3, format: core.format, packId: core.packId, attribution: core.attribution, bbox: core.bbox, origin: core.origin,
    metersPerDeg: core.metersPerDeg, yDown: true, threeBlocksM: core.threeBlocksM, bounds: core.bounds,
    hq: core.hq, rival: core.rival, hqLatLon: core.hqLatLon,
    nodes, edges, pois, nodeFlags, nodeZone, dropNodes, precomputed,
    zones: core.zones, places: core.places, airport: core.airport, overview: core.overview, tileInfo: core.tiles,
    stats: { nodes: N, edges: E, pois: P.n, foodish: pois.filter((p) => p.c === 'food' || p.c === 'cafe' || p.c === 'grocery').length, alleyEdges: edges.filter((e) => e.al).length, tiles: core.tiles.index.length, packId: core.packId },
  };
  return map;
}

/** Decode one render tile (coordinates → absolute map metres, Float64Array rings/polylines). */
export function decodeTile(t) {
  const ox = t.x0, oy = t.y0;
  return {
    c: t.c, r: t.r, key: `${t.c}_${t.r}`,
    polys: t.p.map(([k, ...rings]) => ({ k, rings: rings.map((r) => decodePath(r, ox, oy)) })),
    lines: t.l.map(([k, w, pts]) => ({ k, w, pts: decodePath(pts, ox, oy) })),
    zones: (t.z || []).map(([id, ring]) => ({ id, ring: decodePath(ring, ox, oy) })),
    poi: t.poi || [], places: t.pl || [],
  };
}

/** Lazy tile cache keyed by "c_r". `fetchJson(relPath)` returns parsed JSON. */
export class TileStore {
  constructor(info, fetchJson, { maxTiles = 64 } = {}) {
    this.info = info; this.fetchJson = fetchJson; this.maxTiles = maxTiles;
    this.exists = new Map(info.index.map(([c, r, bytes, gz]) => [`${c}_${r}`, { c, r, bytes, gz }]));
    this.cache = new Map(); this.pending = new Map(); this.loads = 0;
  }
  rect(c, r) { const s = this.info.size; return { minX: this.info.x0 + c * s, minY: this.info.y0 + r * s, maxX: this.info.x0 + (c + 1) * s, maxY: this.info.y0 + (r + 1) * s }; }
  /** Tile keys that exist and overlap the AABB. */
  keysFor(minX, minY, maxX, maxY) {
    const s = this.info.size, out = [];
    const c0 = Math.max(0, Math.floor((minX - this.info.x0) / s)), c1 = Math.min(this.info.cols - 1, Math.floor((maxX - this.info.x0) / s));
    const r0 = Math.max(0, Math.floor((minY - this.info.y0) / s)), r1 = Math.min(this.info.rows - 1, Math.floor((maxY - this.info.y0) / s));
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (this.exists.has(`${c}_${r}`)) out.push(`${c}_${r}`);
    return out;
  }
  get(key) { const t = this.cache.get(key); if (t) { this.cache.delete(key); this.cache.set(key, t); } return t || null; }
  async load(key) {
    if (this.cache.has(key)) return this.get(key);
    if (this.pending.has(key)) return this.pending.get(key);
    const p = this.fetchJson(`${this.info.dir}/${key}.json`).then((j) => {
      const t = decodeTile(j); this.cache.set(key, t); this.pending.delete(key); this.loads++;
      while (this.cache.size > this.maxTiles) this.cache.delete(this.cache.keys().next().value); // LRU
      return t;
    }, (err) => { this.pending.delete(key); throw err; });
    this.pending.set(key, p);
    return p;
  }
  /** Load every tile overlapping the view (plus `margin` metres) and resolve to the decoded tiles. */
  ensureView(minX, minY, maxX, maxY, margin = 500) {
    return Promise.all(this.keysFor(minX - margin, minY - margin, maxX + margin, maxY + margin).map((k) => this.load(k)));
  }
  /** Already-loaded tiles overlapping the view (synchronous, for the render loop). */
  visible(minX, minY, maxX, maxY) { return this.keysFor(minX, minY, maxX, maxY).map((k) => this.cache.get(k)).filter(Boolean); }
}

/** Browser/PWA loader. `base` ends with '/'. */
export async function loadBigMap({ base = DEFAULT_BASE, fetchFn = globalThis.fetch, maxTiles } = {}) {
  const fetchJson = async (rel) => {
    const r = await fetchFn(base + rel);
    if (!r.ok) throw new Error(`bigmap: ${base + rel} → HTTP ${r.status}`);
    return r.json();
  };
  const map = decodeCore(await fetchJson('core.json'));
  map.tiles = new TileStore(map.tileInfo, fetchJson, { maxTiles });
  return map;
}

/** Node helper (tests/tools): a fetch() that reads files under `dir`. */
export async function dirFetch(dir) {
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  return async (url) => {
    try { const body = await fs.readFile(path.join(dir, String(url).replace(/^\.?\/?/, ''))); return { ok: true, status: 200, json: async () => JSON.parse(body) }; }
    catch { return { ok: false, status: 404, json: async () => null }; }
  };
}

const NODE_GRID = 100;
/** Nearest node passing `ok(i)` (default: main SCC + local road = a valid drop). Grid built lazily. */
export function nearestNodeBig(map, x, y, ok = (i) => (map.nodeFlags[i] & NODE_FLAG.DROP) !== 0, maxR = 5000) {
  if (!map._ng) {
    const g = new Map();
    map.nodes.forEach((n, i) => { const k = Math.floor(n.x / NODE_GRID) * 100000 + Math.floor(n.y / NODE_GRID); let b = g.get(k); if (!b) g.set(k, (b = [])); b.push(i); });
    map._ng = g;
  }
  const cx = Math.floor(x / NODE_GRID), cy = Math.floor(y / NODE_GRID);
  let best = -1, bd = Infinity;
  for (let r = 0; r * NODE_GRID <= maxR; r++) {
    for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      for (const i of map._ng.get((cx + dx) * 100000 + cy + dy) || []) {
        if (!ok(i)) continue;
        const n = map.nodes[i], d = (n.x - x) ** 2 + (n.y - y) ** 2;
        if (d < bd) { bd = d; best = i; }
      }
    }
    if (best >= 0 && Math.sqrt(bd) <= r * NODE_GRID) break;
  }
  return best < 0 ? null : best;
}

/**
 * Re-anchor a car from an older save (v2 pack or a previous bigmap build) onto this pack.
 * x/y are in the same projection, so the car stays on the same street; only indices are rebuilt.
 * Returns true if the car was changed.
 */
export function resolveSavedCar(map, car, savedPackId = null) {
  if (!car) return false;
  const same = savedPackId && savedPackId === map.packId;
  const okNode = Number.isInteger(car.node) && car.node >= 0 && car.node < map.nodes.length && (map.nodeFlags[car.node] & NODE_FLAG.MAIN);
  if (same && okNode) return false;
  const hasXY = Number.isFinite(car.x) && Number.isFinite(car.y);
  const n = hasXY ? nearestNodeBig(map, car.x, car.y, (i) => (map.nodeFlags[i] & NODE_FLAG.MAIN) !== 0) : map.hq;
  car.node = n ?? map.hq;
  const p = map.nodes[car.node];
  car.x = p.x; car.y = p.y;
  car.wp = []; car.path = null; car.edgePath = null; car.pathI = 0; car.route = null;
  return true;
}

/** Zone (town / village / airport) record for a node. */
export function zoneOfNode(map, i) { return map.zones[map.nodeZone[i]] || map.zones[0]; }

export { NODE_FLAG, EDGE_FLAG };
