/**
 * Road graph helpers: adjacency, A* routing, congestion costs, alley flags.
 * threeBlocksM ≈ 240 (documented ~80m city block × 3).
 */
export const THREE_BLOCKS_M = 240;

export function buildAdjacency(map) {
  const adj = Array.from({ length: map.nodes.length }, () => []);
  for (let i = 0; i < map.edges.length; i++) {
    const e = map.edges[i];
    // ow: 0 both, 1 a->b, -1 b->a
    if (e.ow !== -1) adj[e.a].push({ to: e.b, e, i, rev: false });
    if (e.ow !== 1) adj[e.b].push({ to: e.a, e, i, rev: true });
  }
  return adj;
}

export function edgeBaseCost(e, congestion = 0) {
  // congestion 0 clear, 1 slow, 2 jammed → multiplies travel
  const mult = congestion <= 0 ? 1 : congestion === 1 ? 1.55 : 2.6;
  // alleys slightly longer effective but bypass main congestion when jammed
  let c = e.l * mult;
  if (e.al && congestion >= 2) c = e.l * 1.15; // sneak past jam
  else if (e.al) c = e.l * 1.08;
  return c;
}

/**
 * Deterministic congestion 0|1|2 for edge index from seed+time bucket.
 * Based on "number of cars" abstract load, not live traffic.
 */
export function edgeCongestion(edgeIndex, seed, timeSec, ambientLoad = 0) {
  // cheap hash
  let h = (edgeIndex * 374761 + (seed | 0) * 97 + Math.floor(timeSec / 45) * 13) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  const base = (h % 1000) / 1000;
  const load = Math.min(1, Math.max(0, ambientLoad));
  const v = base * 0.7 + load * 0.3;
  if (v > 0.82) return 2;
  if (v > 0.55) return 1;
  return 0;
}

export function astar(map, adj, from, to, opts = {}) {
  const { congestionAt = () => 0, avoidAlleys = false, preferAlleys = false, maxExpanded = 8000 } = opts;
  if (from === to) return { path: [from], edges: [], cost: 0 };
  const N = map.nodes.length;
  const gScore = new Float64Array(N).fill(Infinity);
  const fScore = new Float64Array(N).fill(Infinity);
  const came = new Int32Array(N).fill(-1);
  const cameE = new Int32Array(N).fill(-1);
  const closed = new Uint8Array(N);
  gScore[from] = 0;
  const tx = map.nodes[to].x, ty = map.nodes[to].y;
  const heur = (i) => Math.hypot(map.nodes[i].x - tx, map.nodes[i].y - ty);
  fScore[from] = heur(from);
  // binary heap of node indices by fScore
  const heap = [from];
  const inHeap = new Uint8Array(N);
  inHeap[from] = 1;
  const less = (a, b) => fScore[a] < fScore[b];
  function swim(i) {
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!less(heap[i], heap[p])) break;
      [heap[i], heap[p]] = [heap[p], heap[i]];
      i = p;
    }
  }
  function sink(i) {
    for (;;) {
      let s = i, l = i * 2 + 1, r = l + 1;
      if (l < heap.length && less(heap[l], heap[s])) s = l;
      if (r < heap.length && less(heap[r], heap[s])) s = r;
      if (s === i) break;
      [heap[i], heap[s]] = [heap[s], heap[i]];
      i = s;
    }
  }
  function push(n) { heap.push(n); inHeap[n] = 1; swim(heap.length - 1); }
  function pop() {
    const n = heap[0];
    const last = heap.pop();
    inHeap[n] = 0;
    if (heap.length) { heap[0] = last; sink(0); }
    return n;
  }

  let expanded = 0;
  while (heap.length && expanded < maxExpanded) {
    const u = pop();
    if (closed[u]) continue;
    closed[u] = 1;
    expanded++;
    if (u === to) break;
    for (const link of adj[u]) {
      if (avoidAlleys && link.e.al) continue;
      const cong = congestionAt(link.i);
      let step = edgeBaseCost(link.e, cong);
      if (preferAlleys && link.e.al && cong >= 1) step *= 0.92;
      const tent = gScore[u] + step;
      if (tent < gScore[link.to]) {
        came[link.to] = u;
        cameE[link.to] = link.i;
        gScore[link.to] = tent;
        fScore[link.to] = tent + heur(link.to);
        if (!inHeap[link.to]) push(link.to);
        else {
          // decrease-key via swim if present — rebuild push if needed
          const idx = heap.indexOf(link.to);
          if (idx >= 0) swim(idx);
        }
      }
    }
  }
  if (came[to] < 0 && from !== to) return null;
  const path = [];
  const edges = [];
  for (let cur = to; cur !== -1; cur = came[cur]) {
    path.push(cur);
    if (cameE[cur] >= 0) edges.push(cameE[cur]);
    if (cur === from) break;
  }
  path.reverse();
  edges.reverse();
  return { path, edges, cost: gScore[to], expanded };
}

export function nearestNode(map, x, y) {
  let best = 0, bd = Infinity;
  for (let i = 0; i < map.nodes.length; i++) {
    const d = Math.hypot(map.nodes[i].x - x, map.nodes[i].y - y);
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

/** Union of disks around points; returns predicate (x,y)=>bool and list of centers. */
export function trafficActiveZone(centers, radiusM = THREE_BLOCKS_M) {
  const r2 = radiusM * radiusM;
  return {
    radiusM,
    centers,
    contains(x, y) {
      for (const c of centers) {
        const dx = c.x - x, dy = c.y - y;
        if (dx * dx + dy * dy <= r2) return true;
      }
      return false;
    },
  };
}

export function projectLonLat(map, lat, lon) {
  return {
    x: (lon - map.origin.lon) * map.metersPerDeg.lon,
    // v2 packs store north-up screen coordinates (y grows southward); v1 stored y = +north.
    y: (map.yDown ? -1 : 1) * (lat - map.origin.lat) * map.metersPerDeg.lat,
  };
}
