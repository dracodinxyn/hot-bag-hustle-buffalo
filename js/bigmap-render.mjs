/**
 * Draw bigmap render tiles / overview on any Canvas2D-like context (browser canvas or @napi-rs/canvas).
 * `T` = { s: scale (px per metre), ox, oy } so screen = ((x - ox) * s, (y - oy) * s).
 */
export const PALETTE = Object.freeze({
  land: '#4faa4a', farm: '#c9d77a', residential: '#f3d5a8', commercial: '#f0b8c0', retail: '#f7a6b8', industrial: '#c9b5e0',
  airport: '#d8dde4', wood: '#2f8a3c', wetland: '#6fb58f', park: '#62c25a', golf: '#8fd46a', cemetery: '#9cc58a', pitch: '#7fd36a',
  sand: '#f2dc98', water: '#3a9fe0', parking: '#b9bcc2', apron: '#a9aeb6', runway: '#4a4e55', terminal: '#e7eaef',
  river: '#3a9fe0', canal: '#3a9fe0', stream: '#5ab4ee', rail: '#7a6a5a', taxiway: '#7d828a',
});
function ringPath(g, ring, T) {
  g.moveTo((ring[0] - T.ox) * T.s, (ring[1] - T.oy) * T.s);
  for (let i = 2; i < ring.length; i += 2) g.lineTo((ring[i] - T.ox) * T.s, (ring[i + 1] - T.oy) * T.s);
  g.closePath();
}
/** Zone tint, areas, then water/rail/runway lines. Roads are drawn by the game on top. */
export function drawBigmapTile(g, tile, T, { zones = null, zoneAlpha = 0.35, palette = PALETTE } = {}) {
  if (zones) {
    g.globalAlpha = zoneAlpha;
    for (const z of tile.zones) { g.fillStyle = zones[z.id]?.color || '#ddd'; g.beginPath(); ringPath(g, z.ring, T); g.fill(); }
    g.globalAlpha = 1;
  }
  for (const p of tile.polys) {
    g.fillStyle = palette[p.k] || '#888';
    g.beginPath(); for (const r of p.rings) ringPath(g, r, T); g.fill('evenodd');
  }
  g.lineCap = 'round'; g.lineJoin = 'round';
  for (const l of tile.lines) {
    g.strokeStyle = palette[l.k] || '#888';
    g.lineWidth = Math.max(l.k === 'rail' ? 1 : 0.8, l.w * T.s);
    if (l.k === 'rail') g.setLineDash?.([Math.max(2, 6 * T.s * 10), Math.max(2, 4 * T.s * 10)]);
    g.beginPath(); const p = l.pts;
    g.moveTo((p[0] - T.ox) * T.s, (p[1] - T.oy) * T.s);
    for (let i = 2; i < p.length; i += 2) g.lineTo((p[i] - T.ox) * T.s, (p[i + 1] - T.oy) * T.s);
    g.stroke();
    if (l.k === 'rail') g.setLineDash?.([]);
  }
}
/** Low-detail water/park/wood/airport for the zoomed-out view (lives in core, no tiles needed). */
export function drawOverview(g, overview, T, palette = PALETTE) {
  for (const [k, ...rings] of overview.p) {
    g.fillStyle = palette[k] || '#888'; g.beginPath();
    for (const enc of rings) {
      let x = 0, y = 0; let first = true;
      for (let i = 0; i < enc.length; i += 2) {
        x += enc[i]; y += enc[i + 1];
        const sx = (x / 10 + overview.x0 - T.ox) * T.s, sy = (y / 10 + overview.y0 - T.oy) * T.s;
        if (first) { g.moveTo(sx, sy); first = false; } else g.lineTo(sx, sy);
      }
      g.closePath();
    }
    g.fill('evenodd');
  }
}
const ROAD_W = { motorway: 22, trunk: 18, motorway_link: 9, trunk_link: 9, primary: 14, secondary: 12, tertiary: 10, primary_link: 8, secondary_link: 8, tertiary_link: 7, unclassified: 8, residential: 7, living_street: 6, service: 5 };
const ROAD_C = { motorway: '#5d626c', trunk: '#5d626c', motorway_link: '#565b64', trunk_link: '#565b64', primary: '#454951', secondary: '#454951', tertiary: '#3e4249' };
/** Plain road drawing (for previews/tests; the game uses js/road-render.mjs). */
export function drawRoadsSimple(g, map, T, { minPx = 0.7, edgeIds = null } = {}) {
  const order = ['service', 'living_street', 'residential', 'unclassified', 'tertiary_link', 'secondary_link', 'primary_link', 'tertiary', 'secondary', 'primary', 'trunk_link', 'motorway_link', 'trunk', 'motorway'];
  const ids = edgeIds || map.edges.map((_, i) => i);
  const byHw = new Map(order.map((h) => [h, []]));
  for (const i of ids) byHw.get(map.edges[i].hw)?.push(i);
  g.lineCap = 'round';
  for (const h of order) {
    const list = byHw.get(h); if (!list.length) continue;
    g.strokeStyle = ROAD_C[h] || '#3a3e46';
    g.lineWidth = Math.max(minPx * (ROAD_W[h] >= 12 ? 1.8 : 1), ROAD_W[h] * T.s);
    g.beginPath();
    for (const i of list) {
      const e = map.edges[i], a = map.nodes[e.a], b = map.nodes[e.b];
      g.moveTo((a.x - T.ox) * T.s, (a.y - T.oy) * T.s); g.lineTo((b.x - T.ox) * T.s, (b.y - T.oy) * T.s);
    }
    g.stroke();
  }
}
