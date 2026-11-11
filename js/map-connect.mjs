/**
 * Finish the street graph so no road looks cut off mid-block.
 * Existing node and edge indices are preserved (new ones are appended) so saves stay valid.
 *
 *  - Snap near-miss intersections (nodes that almost touch but were never joined — often tile seams).
 *  - Bridge short gaps on the same named / same-ref road, and freeway stubs that almost meet.
 *  - Extend stubs that already point at the map edge so they run cleanly to the bound.
 *  - Cap remaining interior dead-ends with a small cul-de-sac bulb so they look finished,
 *    not like a road the cartographer forgot to complete.
 */
export const EDGE_TOL_M = 80;
export const SNAP_M = 2.5;
export const SNAP_STUB_M = 10;

const CELL = 40;
const CONNECT_M = 40;
const CONNECT_FREEWAY_M = 90;
const EXTEND_M = 220;
const FREEWAY = new Set(['motorway', 'trunk', 'motorway_link', 'trunk_link']);

const gridKey = (x, y) => (Math.floor(x / CELL) | 0) + ',' + (Math.floor(y / CELL) | 0);

function buildGrid(nodes) {
  const g = new Map();
  for (let i = 0; i < nodes.length; i++) {
    const k = gridKey(nodes[i].x, nodes[i].y);
    let b = g.get(k); if (!b) g.set(k, (b = [])); b.push(i);
  }
  return g;
}

function nearby(grid, nodes, i, r) {
  const n = nodes[i], out = [];
  const rCells = Math.ceil(r / CELL);
  const cx = Math.floor(n.x / CELL), cy = Math.floor(n.y / CELL);
  for (let dx = -rCells; dx <= rCells; dx++) {
    for (let dy = -rCells; dy <= rCells; dy++) {
      const b = grid.get((cx + dx) + ',' + (cy + dy)); if (!b) continue;
      for (const j of b) {
        if (j === i) continue;
        const d = Math.hypot(nodes[j].x - n.x, nodes[j].y - n.y);
        if (d > 0 && d <= r) out.push({ j, d });
      }
    }
  }
  return out;
}

function degrees(map) {
  const deg = new Uint16Array(map.nodes.length);
  const inc = Array.from({ length: map.nodes.length }, () => []);
  map.edges.forEach((e, i) => {
    if (e.a === e.b) return;
    deg[e.a]++; deg[e.b]++;
    inc[e.a].push(i); inc[e.b].push(i);
  });
  return { deg, inc };
}

function boundDist(n, b) {
  const l = n.x - b.minX, r = b.maxX - n.x, t = n.y - b.minY, o = b.maxY - n.y;
  let d = l, side = 'w';
  if (r < d) { d = r; side = 'e'; }
  if (t < d) { d = t; side = 'n'; }
  if (o < d) { d = o; side = 's'; }
  return { d, side };
}

export function atMapEdge(n, bounds, tol = EDGE_TOL_M) {
  return boundDist(n, bounds).d <= tol;
}

function otherEnd(e, i) { return e.a === i ? e.b : e.a; }

function copyRoad(e, a, b, l) {
  const o = { a, b, l, ow: e.ow | 0, al: e.al | 0, hw: e.hw || 'residential' };
  if (e.n) o.n = e.n;
  if (e.r) o.r = e.r;
  if (e.lf != null) o.lf = e.lf;
  if (e.lb != null) o.lb = e.lb;
  if (e.ct) o.ct = e.ct;
  if (e.ms) o.ms = e.ms;
  if (e.br) o.br = e.br;
  if (e.tn) o.tn = e.tn;
  if (e.ly) o.ly = e.ly;
  return o;
}

function hasEdge(inc, edges, a, b) {
  for (const i of inc[a]) {
    const e = edges[i];
    if ((e.a === a && e.b === b) || (e.a === b && e.b === a)) return true;
  }
  return false;
}

function addEdge(map, inc, e) {
  const i = map.edges.length;
  map.edges.push(e);
  inc[e.a].push(i);
  inc[e.b].push(i);
  return i;
}

function addNode(map, inc, x, y) {
  const i = map.nodes.length;
  map.nodes.push({ x, y });
  inc.push([]);
  return i;
}

/** Rewire every edge of `from` onto `to`. Leaves `from` isolated. */
function snapNode(map, inc, from, to) {
  if (from === to) return 0;
  let n = 0;
  for (const ei of inc[from].slice()) {
    const e = map.edges[ei];
    if (e.a === from) e.a = to;
    if (e.b === from) e.b = to;
    if (e.a === e.b) { e.l = 0; continue; }
    const A = map.nodes[e.a], B = map.nodes[e.b];
    e.l = Math.hypot(B.x - A.x, B.y - A.y) || e.l;
    inc[to].push(ei);
    n++;
  }
  inc[from].length = 0;
  return n;
}

function stubDir(map, inc, i) {
  const ei = inc[i][0]; if (ei == null) return null;
  const e = map.edges[ei], o = otherEnd(e, i);
  const A = map.nodes[o], B = map.nodes[i];
  const L = Math.hypot(B.x - A.x, B.y - A.y) || 1;
  return { x: (B.x - A.x) / L, y: (B.y - A.y) / L, e, o };
}

/**
 * Mutates `map`. Safe to call once; existing indices stay put.
 * Returns a small stats object (for tests / logs).
 */
export function connectMap(map) {
  if (!map?.nodes || !map?.edges || !map.bounds) return { snapped: 0, bridged: 0, extended: 0, bulbs: 0 };
  const bounds = map.bounds;
  let { inc } = degrees(map);
  let grid = buildGrid(map.nodes);
  let snapped = 0, bridged = 0, extended = 0, bulbs = 0;

  // ---- 1. snap near-miss nodes
  const parent = new Int32Array(map.nodes.length);
  for (let i = 0; i < parent.length; i++) parent[i] = i;
  const find = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  const union = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[a] = b; };

  for (let i = 0; i < map.nodes.length; i++) {
    const degI = inc[i].length;
    const r = degI <= 1 ? SNAP_STUB_M : SNAP_M;
    for (const { j, d } of nearby(grid, map.nodes, i, r)) {
      if (j < i) continue;
      if (hasEdge(inc, map.edges, i, j)) continue;
      const degJ = inc[j].length;
      const lim = (degI <= 1 || degJ <= 1) ? SNAP_STUB_M : SNAP_M;
      if (d <= lim) union(i, j);
    }
  }
  // snap children onto the member with the highest degree (keep intersections)
  const rootDeg = new Map();
  for (let i = 0; i < map.nodes.length; i++) {
    const r = find(i);
    const d = inc[i].length;
    const prev = rootDeg.get(r);
    if (!prev || d > prev.d) rootDeg.set(r, { i, d });
  }
  for (let i = 0; i < map.nodes.length; i++) {
    const keep = rootDeg.get(find(i)).i;
    if (keep !== i && inc[i].length) snapped += snapNode(map, inc, i, keep);
  }

  // rebuild after rewiring
  ({ inc } = degrees(map));
  grid = buildGrid(map.nodes);

  const roadKey = (e) => (e.r ? 'r:' + e.r : '') + '|' + (e.n ? 'n:' + e.n : '') + '|' + (e.hw || '');

  // ---- 2. bridge short gaps (same road, or any close freeway stubs)
  for (let i = 0; i < map.nodes.length; i++) {
    if (inc[i].length !== 1) continue;
    if (atMapEdge(map.nodes[i], bounds)) continue;
    const e = map.edges[inc[i][0]];
    const key = roadKey(e);
    const isFw = FREEWAY.has(e.hw);
    const r = isFw ? CONNECT_FREEWAY_M : CONNECT_M;
    let best = null;
    for (const nb of nearby(grid, map.nodes, i, r)) {
      if (nb.j === otherEnd(e, i)) continue;
      if (hasEdge(inc, map.edges, i, nb.j)) continue;
      const incJ = inc[nb.j];
      if (!incJ.length) continue;
      let match = false;
      if (isFw) {
        for (const ei of incJ) if (FREEWAY.has(map.edges[ei].hw) && (!e.r || map.edges[ei].r === e.r || !map.edges[ei].r)) { match = true; break; }
      } else if (e.n || e.r) {
        for (const ei of incJ) if (roadKey(map.edges[ei]) === key) { match = true; break; }
      } else if (nb.d <= 8) {
        match = true;
      }
      if (match && (!best || nb.d < best.d)) best = nb;
    }
    if (best) {
      const A = map.nodes[i], B = map.nodes[best.j];
      addEdge(map, inc, copyRoad(e, i, best.j, Math.hypot(B.x - A.x, B.y - A.y) || 1));
      bridged++;
    }
  }

  ({ inc } = degrees(map));
  grid = buildGrid(map.nodes);

  // ---- 3. extend stubs that already lean toward the map edge
  for (let i = 0; i < map.nodes.length; i++) {
    if (inc[i].length !== 1) continue;
    const n = map.nodes[i];
    const bd = boundDist(n, bounds);
    if (bd.d > EXTEND_M || bd.d <= 0.5) continue;
    const dir = stubDir(map, inc, i); if (!dir) continue;
    let tx = n.x, ty = n.y, toward = 0;
    if (bd.side === 'w') { tx = bounds.minX; toward = -dir.x; }
    else if (bd.side === 'e') { tx = bounds.maxX; toward = dir.x; }
    else if (bd.side === 'n') { ty = bounds.minY; toward = -dir.y; }
    else { ty = bounds.maxY; toward = dir.y; }
    if (toward < 0.15) continue;
    const j = addNode(map, inc, tx, ty);
    addEdge(map, inc, copyRoad(dir.e, i, j, Math.hypot(tx - n.x, ty - n.y) || 1));
    extended++;
  }

  ({ inc } = degrees(map));

  // ---- 4. cul-de-sac bulbs for leftover interior danglers
  for (let i = 0; i < map.nodes.length; i++) {
    if (inc[i].length !== 1) continue;
    if (atMapEdge(map.nodes[i], bounds)) continue;
    const dir = stubDir(map, inc, i); if (!dir) continue;
    const n = map.nodes[i];
    const px = -dir.y, py = dir.x;
    const tip = 11, mid = 7, half = 5;
    const l = addNode(map, inc, n.x + dir.x * mid + px * half, n.y + dir.y * mid + py * half);
    const t = addNode(map, inc, n.x + dir.x * tip, n.y + dir.y * tip);
    const r = addNode(map, inc, n.x + dir.x * mid - px * half, n.y + dir.y * mid - py * half);
    const mk = (a, b) => addEdge(map, inc, copyRoad(dir.e, a, b, Math.hypot(map.nodes[b].x - map.nodes[a].x, map.nodes[b].y - map.nodes[a].y) || 1));
    mk(i, l); mk(l, t); mk(t, r); mk(r, i);
    bulbs++;
  }

  return { snapped, bridged, extended, bulbs, nodes: map.nodes.length, edges: map.edges.length };
}

/** Degree-1 node indices that are not at the map edge (should be empty after connectMap). */
export function danglingInterior(map, tol = EDGE_TOL_M) {
  const deg = new Uint16Array(map.nodes.length);
  for (const e of map.edges) {
    if (e.a === e.b) continue;
    deg[e.a]++; deg[e.b]++;
  }
  const out = [];
  for (let i = 0; i < deg.length; i++) {
    if (deg[i] === 1 && !atMapEdge(map.nodes[i], map.bounds, tol)) out.push(i);
  }
  return out;
}
