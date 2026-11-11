/**
 * Cartoony Buffalo colour layer: grass, Lake Erie / Niagara River, parks, and
 * neighbourhood-tinted city blocks derived from loops in the street graph.
 * Drawn under the roads so lane paint, cars and markers stay readable.
 */
export const GRASS = '#4faa4a';
export const WATER = '#3a9fe0';
export const WATER_DEEP = '#2c7fbe';
export const PARK = '#3f9a45';
export const PARK_DEEP = '#2d7a34';
export const BLOCK_FILLS = Object.freeze([
  '#f3d5a8', '#efc08a', '#e09a78', '#f0cc6e', '#d8b48a',
  '#efc8c0', '#c9b5e0', '#f4c49a', '#dcc8a4', '#e8d4b0',
  '#c9a984', '#f2b888', '#ddc09a', '#e6c8a8', '#f7d9b0',
]);

const CELL = 250;

function shoelace(pts) {
  let a = 0;
  for (let i = 0, n = pts.length; i < n; i += 2) {
    const x1 = pts[i], y1 = pts[i + 1], x2 = pts[(i + 2) % n], y2 = pts[(i + 3) % n];
    a += x1 * y2 - x2 * y1;
  }
  return a / 2;
}

function bboxOf(pts) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < pts.length; i += 2) {
    const x = pts[i], y = pts[i + 1];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
  }
  return { minX, minY, maxX, maxY };
}

function hash01(x, y) {
  let h = (Math.floor(x) * 374761 + Math.floor(y) * 668265) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0x846ca68b) >>> 0;
  return (h >>> 0) / 4294967296;
}

function simplify(pts, min = 8) {
  if (pts.length <= 8) return pts;
  const out = [pts[0], pts[1]];
  for (let i = 2; i < pts.length; i += 2) {
    const dx = pts[i] - out[out.length - 2], dy = pts[i + 1] - out[out.length - 1];
    if (dx * dx + dy * dy >= min * min) out.push(pts[i], pts[i + 1]);
  }
  if (out.length < 6) return pts;
  return out;
}

function uniqueUndirected(map) {
  const seen = new Set(), out = [];
  for (const e of map.edges) {
    if (e.a === e.b) continue;
    const a = e.a < e.b ? e.a : e.b, b = e.a < e.b ? e.b : e.a;
    const k = a * 1048576 + b;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(a, b);
  }
  return out;
}

/** Planar face walk on the undirected street graph. Returns packed point arrays. */
function walkFaces(map) {
  const N = map.nodes.length;
  const pairs = uniqueUndirected(map);
  const adj = Array.from({ length: N }, () => []);
  for (let i = 0; i < pairs.length; i += 2) {
    const a = pairs[i], b = pairs[i + 1];
    const A = map.nodes[a], B = map.nodes[b];
    adj[a].push({ to: b, ang: Math.atan2(B.y - A.y, B.x - A.x) });
    adj[b].push({ to: a, ang: Math.atan2(A.y - B.y, A.x - B.x) });
  }
  for (const list of adj) list.sort((p, q) => p.ang - q.ang);
  const idxOf = Array.from({ length: N }, () => new Map());
  for (let i = 0; i < N; i++) for (let k = 0; k < adj[i].length; k++) idxOf[i].set(adj[i][k].to, k);

  const used = new Set();
  const key = (u, v) => u * 1048576 + v;
  const faces = [];
  for (let u = 0; u < N; u++) {
    const list = adj[u];
    for (const step of list) {
      const v0 = step.to;
      if (used.has(key(u, v0))) continue;
      const pts = [];
      let a = u, b = v0, guard = 0;
      while (guard++ < 20000) {
        used.add(key(a, b));
        const n = map.nodes[a];
        pts.push(n.x, n.y);
        const listB = adj[b];
        if (!listB.length) break;
        const iIn = idxOf[b].get(a);
        if (iIn == null) break;
        const nxt = listB[(iIn + 1) % listB.length]; // next CCW neighbour
        a = b; b = nxt.to;
        if (a === u && b === v0) break;
      }
      if (pts.length >= 6) faces.push(simplify(pts, 10));
    }
  }
  return faces;
}

function shorelines(map) {
  const BIN = 80;
  const south = new Map(); // bin x → max y (south, since y grows south)
  const west = new Map();  // bin y → min x
  for (const n of map.nodes) {
    const bx = Math.floor(n.x / BIN), by = Math.floor(n.y / BIN);
    const s = south.get(bx); if (s == null || n.y > s) south.set(bx, n.y);
    const w = west.get(by); if (w == null || n.x < w) west.set(by, n.x);
  }
  const b = map.bounds, pad = 70;
  const southPoly = [b.minX, b.maxY];
  const xs = [...south.keys()].sort((a, c) => a - c);
  for (const bx of xs) southPoly.push(bx * BIN + BIN / 2, south.get(bx) + pad);
  southPoly.push(b.maxX, b.maxY);
  // close along the south + west/east bounds
  southPoly.push(b.maxX, b.maxY, b.minX, b.maxY);

  const westPoly = [b.minX, b.minY];
  const ys = [...west.keys()].sort((a, c) => a - c);
  westPoly.push(b.minX, b.minY);
  for (const by of ys) westPoly.push(west.get(by) - pad, by * BIN + BIN / 2);
  westPoly.push(b.minX, b.maxY);

  return { southPoly, westPoly, south, west, BIN, pad };
}

function classifyFace(pts, area, cx, cy, shore) {
  const abs = Math.abs(area);
  // Outside / around the water: south of the street envelope or west of it.
  const bx = Math.floor(cx / shore.BIN), by = Math.floor(cy / shore.BIN);
  const southY = shore.south.get(bx);
  const westX = shore.west.get(by);
  const nearWater = (southY != null && cy > southY + 20) || (westX != null && cx < westX - 20);
  if (abs > 250000 && nearWater) return 'water';
  if (abs > 800000) return 'outer'; // city-surrounding face; water is painted separately
  if (abs > 14000 && abs < 280000 && !nearWater && hash01(cx, cy) > 0.55) return 'park';
  if (abs >= 280 && abs <= 40000) return 'block';
  if (abs > 40000 && abs <= 14000 * 4 && !nearWater) return 'lot';
  return null;
}

function gridAdd(G, face) {
  const { minX, minY, maxX, maxY } = face;
  for (let gx = Math.floor(minX / CELL); gx <= Math.floor(maxX / CELL); gx++) {
    for (let gy = Math.floor(minY / CELL); gy <= Math.floor(maxY / CELL); gy++) {
      const k = gx + ',' + gy;
      let b = G.get(k); if (!b) G.set(k, (b = [])); b.push(face);
    }
  }
}

function gridQuery(G, view) {
  const seen = new Set(), out = [];
  for (let gx = Math.floor(view.minX / CELL); gx <= Math.floor(view.maxX / CELL); gx++) {
    for (let gy = Math.floor(view.minY / CELL); gy <= Math.floor(view.maxY / CELL); gy++) {
      const b = G.get(gx + ',' + gy); if (!b) continue;
      for (const f of b) if (!seen.has(f)) { seen.add(f); out.push(f); }
    }
  }
  return out;
}

export function buildMapColor(map) {
  const facesRaw = walkFaces(map);
  const shore = shorelines(map);
  const faces = [];
  let nBlock = 0, nPark = 0, nWater = 0;
  for (const pts of facesRaw) {
    const area = shoelace(pts);
    let sx = 0, sy = 0, n = pts.length / 2;
    for (let i = 0; i < pts.length; i += 2) { sx += pts[i]; sy += pts[i + 1]; }
    const cx = sx / n, cy = sy / n;
    const kind = classifyFace(pts, area, cx, cy, shore);
    if (!kind || kind === 'outer') continue;
    const bb = bboxOf(pts);
    let fill;
    if (kind === 'water') { fill = WATER; nWater++; }
    else if (kind === 'park') { fill = PARK; nPark++; }
    else if (kind === 'lot') { fill = '#d8c39a'; nBlock++; }
    else {
      // neighbourhood tint: hash a coarse cell so nearby blocks share a family of colours
      const hood = Math.floor(cx / 420) * 13 + Math.floor(cy / 420);
      fill = BLOCK_FILLS[Math.abs(hood * 17 + Math.floor(hash01(cx, cy) * 4)) % BLOCK_FILLS.length];
      nBlock++;
    }
    faces.push({ pts, kind, fill, cx, cy, area: Math.abs(area), ...bb });
  }
  const grid = new Map();
  for (const f of faces) gridAdd(grid, f);
  return { faces, grid, shore, nBlock, nPark, nWater, grass: GRASS };
}

function pathPoly(c, pts) {
  if (pts.length < 6) return;
  c.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
  c.closePath();
}

function drawWaterBody(c, shore, bounds, view) {
  // Lake Erie (south of the street envelope) + Niagara River (west of it), clipped by view loosely.
  c.fillStyle = WATER;
  c.beginPath();
  const s = shore.southPoly;
  if (s.length >= 6) { pathPoly(c, s); c.fill(); }
  c.beginPath();
  const w = shore.westPoly;
  if (w.length >= 6) { pathPoly(c, w); c.fill(); }
  // deeper tint along the outer rim
  c.strokeStyle = WATER_DEEP;
  c.lineWidth = 18;
  c.beginPath();
  if (s.length >= 6) { c.moveTo(s[2], s[3]); for (let i = 4; i < s.length - 4; i += 2) c.lineTo(s[i], s[i + 1]); }
  c.stroke();
}

/** Draw the colour layer in world metres (same transform as the roads). */
export function drawMapColor(c, map, view, z = 1) {
  const col = map.color; if (!col) return;
  const b = map.bounds;
  c.fillStyle = GRASS;
  c.fillRect(view.minX - 20, view.minY - 20, (view.maxX - view.minX) + 40, (view.maxY - view.minY) + 40);
  drawWaterBody(c, col.shore, b, view);
  const list = gridQuery(col.grid, view);
  // lots / blocks first, parks on top of grass, water faces last so harbours stay blue
  const order = { lot: 0, block: 1, park: 2, water: 3 };
  list.sort((a, b2) => (order[a.kind] ?? 9) - (order[b2.kind] ?? 9));
  for (const f of list) {
    c.fillStyle = f.fill;
    c.beginPath();
    pathPoly(c, f.pts);
    c.fill();
  }
  if (z >= 0.45) {
    // modest block outlines so neighbourhoods read as buildings, not a smear
    c.lineWidth = 1.1;
    c.strokeStyle = 'rgba(80, 50, 30, 0.18)';
    c.beginPath();
    for (const f of list) if (f.kind === 'block' || f.kind === 'lot') pathPoly(c, f.pts);
    c.stroke();
    // a few tree dots in parks
    if (z >= 0.7) {
      c.fillStyle = PARK_DEEP;
      for (const f of list) {
        if (f.kind !== 'park') continue;
        const n = Math.min(18, Math.max(3, Math.floor(f.area / 1800)));
        for (let i = 0; i < n; i++) {
          const u = hash01(f.cx + i * 17, f.cy + i * 9);
          const v = hash01(f.cy + i * 11, f.cx + i * 5);
          const x = f.minX + (f.maxX - f.minX) * (0.2 + 0.6 * u);
          const y = f.minY + (f.maxY - f.minY) * (0.2 + 0.6 * v);
          c.beginPath(); c.arc(x, y, 3.2, 0, 7); c.fill();
        }
      }
    }
  }
}

/** GPS / minimap backdrop in screen pixels via a fit transform. */
export function drawCityColor(g, map, fit) {
  const col = map.color; if (!col) return;
  const { scale: s, ox, oy } = fit;
  const b = map.bounds;
  g.fillStyle = GRASS;
  g.fillRect(b.minX * s + ox, b.minY * s + oy, (b.maxX - b.minX) * s, (b.maxY - b.minY) * s);
  const paint = (pts, fill) => {
    if (pts.length < 6) return;
    g.fillStyle = fill;
    g.beginPath();
    g.moveTo(pts[0] * s + ox, pts[1] * s + oy);
    for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i] * s + ox, pts[i + 1] * s + oy);
    g.closePath(); g.fill();
  };
  paint(col.shore.southPoly, WATER);
  paint(col.shore.westPoly, WATER);
  for (const f of col.faces) {
    if (f.kind === 'block' && f.area < 2000) continue;
    paint(f.pts, f.fill);
  }
}
