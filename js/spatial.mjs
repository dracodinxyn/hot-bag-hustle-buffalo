/** Metric cell grids — TARGETS from cto-performance (not measured). */
export const CELL = 80;
export const AMBIENT_R = 240; // threeBlocksM
export const AMBIENT_CAP = 80;

export function cellKey(cx, cy) {
  return ((cx & 0xffff) << 16) | (cy & 0xffff);
}
export function cellOf(x, y) {
  return cellKey(Math.floor(x / CELL), Math.floor(y / CELL));
}

export function buildEdgeGrid(map) {
  const grid = new Map();
  for (let i = 0; i < map.edges.length; i++) {
    const e = map.edges[i];
    const a = map.nodes[e.a], b = map.nodes[e.b];
    const minX = Math.floor(Math.min(a.x, b.x) / CELL);
    const maxX = Math.floor(Math.max(a.x, b.x) / CELL);
    const minY = Math.floor(Math.min(a.y, b.y) / CELL);
    const maxY = Math.floor(Math.max(a.y, b.y) / CELL);
    for (let cx = minX; cx <= maxX; cx++) for (let cy = minY; cy <= maxY; cy++) {
      const k = cellKey(cx, cy);
      let arr = grid.get(k);
      if (!arr) grid.set(k, (arr = []));
      arr.push(i);
    }
  }
  return grid;
}

export function buildPoiGrid(pois) {
  const grid = new Map();
  for (let i = 0; i < pois.length; i++) {
    const k = cellOf(pois[i].x, pois[i].y);
    let arr = grid.get(k);
    if (!arr) grid.set(k, (arr = []));
    arr.push(i);
  }
  return grid;
}

export function forCellsInAABB(minX, minY, maxX, maxY, fn) {
  const x0 = Math.floor(minX / CELL), x1 = Math.floor(maxX / CELL);
  const y0 = Math.floor(minY / CELL), y1 = Math.floor(maxY / CELL);
  for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) fn(cellKey(cx, cy));
}

export function edgesInAABB(edgeGrid, minX, minY, maxX, maxY) {
  const seen = new Set(), out = [];
  forCellsInAABB(minX, minY, maxX, maxY, (k) => {
    const arr = edgeGrid.get(k);
    if (!arr) return;
    for (const id of arr) if (!seen.has(id)) { seen.add(id); out.push(id); }
  });
  return out;
}

export function poisInAABB(poiGrid, pois, minX, minY, maxX, maxY) {
  const seen = new Set(), out = [];
  forCellsInAABB(minX, minY, maxX, maxY, (k) => {
    const arr = poiGrid.get(k);
    if (!arr) return;
    for (const id of arr) {
      if (seen.has(id)) continue;
      seen.add(id);
      const p = pois[id];
      if (p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY) out.push(id);
    }
  });
  return out;
}

/** Union of disks around hired drivers; return up to CAP ambient spawn edge ids. */
export function ambientCandidateEdges(edgeGrid, centers, radius = AMBIENT_R, cap = AMBIENT_CAP) {
  const r2 = radius * radius;
  const seen = new Set(), out = [];
  for (const c of centers) {
    const x0 = Math.floor((c.x - radius) / CELL), x1 = Math.floor((c.x + radius) / CELL);
    const y0 = Math.floor((c.y - radius) / CELL), y1 = Math.floor((c.y + radius) / CELL);
    for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) {
      const arr = edgeGrid.get(cellKey(cx, cy));
      if (!arr) continue;
      for (const id of arr) {
        if (seen.has(id)) continue;
        seen.add(id);
        out.push(id);
        if (out.length >= cap * 8) break; // gather then trim
      }
    }
  }
  // fair trim
  if (out.length > cap) {
    const step = out.length / cap;
    const picked = [];
    for (let i = 0; i < cap; i++) picked.push(out[Math.floor(i * step)]);
    return picked;
  }
  return out;
}

export function inDiskUnion(x, y, centers, radius = AMBIENT_R) {
  const r2 = radius * radius;
  for (const c of centers) {
    const dx = c.x - x, dy = c.y - y;
    if (dx * dx + dy * dy <= r2) return true;
  }
  return false;
}

/**
 * Edges that may receive a yellow/red congestion overlay: remaining route
 * segments of hired drivers, plus nearby edges within ~3 blocks (240m).
 * Never walks the whole city when an edgeGrid is provided.
 */
export function pathwayTrafficEdgeIds(map, cars, { radiusM = AMBIENT_R, edgeGrid = null } = {}) {
  const seen = new Set(), out = [];
  const add = (id) => {
    const i = Number(id);
    if (!Number.isInteger(i) || i < 0 || i >= (map.edges?.length || 0) || seen.has(i)) return;
    seen.add(i);
    out.push(i);
  };
  const r = Math.max(0, radiusM || 0), r2 = r * r;
  const nearPoint = (x, y) => {
    if (!edgeGrid || !Number.isFinite(x) || !Number.isFinite(y) || !r) return;
    const ids = edgesInAABB(edgeGrid, x - r, y - r, x + r, y + r);
    for (const id of ids) {
      const e = map.edges[id], a = map.nodes[e.a], b = map.nodes[e.b];
      if (!a || !b) continue;
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      if ((a.x - x) * (a.x - x) + (a.y - y) * (a.y - y) <= r2
        || (b.x - x) * (b.x - x) + (b.y - y) * (b.y - y) <= r2
        || (mx - x) * (mx - x) + (my - y) * (my - y) <= r2) add(id);
    }
  };
  for (const c of cars || []) {
    if (!c || c.drv == null || c.drv === false || c.status === 'totaled') continue;
    const path = c.edgePath || [];
    const start = Math.max(0, c.pathI | 0);
    for (let i = start; i < path.length; i++) add(path[i]);
    if (Number.isFinite(c.x) && Number.isFinite(c.y)) nearPoint(c.x, c.y);
    for (let i = start; i < path.length; i++) {
      const e = map.edges[path[i]];
      if (!e) continue;
      const a = map.nodes[e.a], b = map.nodes[e.b];
      if (a) nearPoint(a.x, a.y);
      if (b) nearPoint(b.x, b.y);
    }
    for (const wp of c.wp || []) {
      if (Array.isArray(wp)) nearPoint(wp[0], wp[1]);
      else if (wp && Number.isFinite(wp.x)) nearPoint(wp.x, wp.y);
    }
  }
  return out;
}

/** Congestion overlay states to actually stroke. Clear (0) is omitted. */
export function trafficOverlaySegments(edgeIds, congestionAt) {
  const yellow = [], red = [];
  if (typeof congestionAt !== 'function') return { yellow, red, considered: edgeIds.length, drawn: 0 };
  for (const id of edgeIds) {
    const state = congestionAt(id);
    if (state === 1) yellow.push(id);
    else if (state === 2) red.push(id);
  }
  return { yellow, red, considered: edgeIds.length, drawn: yellow.length + red.length };
}

/** Node grid — generic over any pack size. 100 m cells stay fast at ~250k nodes. */
export const NODE_CELL = 100;

function cellKeyAt(x, y, cell) {
  return cellKey(Math.floor(x / cell), Math.floor(y / cell));
}

/** Grid of node indices. Optional `ok(i)` keeps the cell lists small (e.g. drop nodes only). */
export function buildNodeGrid(map, { cell = NODE_CELL, ok = null } = {}) {
  const grid = new Map();
  const nodes = map.nodes;
  let n = 0;
  for (let i = 0; i < nodes.length; i++) {
    if (ok && !ok(i)) continue;
    const nd = nodes[i];
    const k = cellKeyAt(nd.x, nd.y, cell);
    let arr = grid.get(k);
    if (!arr) grid.set(k, (arr = []));
    arr.push(i);
    n++;
  }
  return { cell, map: grid, n };
}

/**
 * Nearest node to (x,y) via ring expansion. Optional `ok(i)` filter (main SCC, local roads, …).
 * Returns -1 if nothing in maxR satisfies the filter.
 */
export function nearestFromGrid(map, nodeGrid, x, y, { ok = null, maxR = 4000 } = {}) {
  if (!nodeGrid) return -1;
  const cell = nodeGrid.cell || NODE_CELL;
  const grid = nodeGrid.map || nodeGrid;
  const cx = Math.floor(x / cell), cy = Math.floor(y / cell);
  let best = -1, bd = Infinity;
  const maxRing = Math.max(1, Math.ceil((maxR || 0) / cell));
  for (let ring = 0; ring <= maxRing; ring++) {
    const x0 = cx - ring, x1 = cx + ring, y0 = cy - ring, y1 = cy + ring;
    for (let ix = x0; ix <= x1; ix++) {
      for (let iy = y0; iy <= y1; iy++) {
        if (ring > 0 && ix !== x0 && ix !== x1 && iy !== y0 && iy !== y1) continue;
        const arr = grid.get(cellKey(ix, iy));
        if (!arr) continue;
        for (const i of arr) {
          if (ok && !ok(i)) continue;
          const nd = map.nodes[i];
          const d = Math.hypot(nd.x - x, nd.y - y);
          if (d < bd) { bd = d; best = i; }
        }
      }
    }
    if (best >= 0 && bd <= (ring + 1) * cell) break;
  }
  return best;
}

/** Nodes whose exact position falls in the AABB (optionally further filtered). */
export function nodesInAABB(nodeGrid, map, minX, minY, maxX, maxY, ok = null) {
  const cell = nodeGrid.cell || NODE_CELL;
  const grid = nodeGrid.map || nodeGrid;
  const out = [];
  const x0 = Math.floor(minX / cell), x1 = Math.floor(maxX / cell);
  const y0 = Math.floor(minY / cell), y1 = Math.floor(maxY / cell);
  for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) {
    const arr = grid.get(cellKey(cx, cy));
    if (!arr) continue;
    for (const i of arr) {
      if (ok && !ok(i)) continue;
      const n = map.nodes[i];
      if (n.x >= minX && n.x <= maxX && n.y >= minY && n.y <= maxY) out.push(i);
    }
  }
  return out;
}
