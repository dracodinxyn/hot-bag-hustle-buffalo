/**
 * The Buffalo map pack ships as two JSON parts (each under the deploy tool's per-file limit):
 *   part1 = all metadata + nodes + POIs + edges[0 .. edgeSplit)
 *   part2 = { edges: edges[edgeSplit ..] }
 * Edge order is preserved, so edge indices (saved routes, signals) are identical to the full pack.
 * Built by tools/split-map.mjs from the full pack.
 */
import { connectMap } from './map-connect.mjs';
import { installHighwayLayout } from './highway.mjs';
import { buildMapColor } from './map-color.mjs';
import { installRoutable } from './routable.mjs';
import { placeFlipsCorner } from './flips-corner.mjs';

export const MAP_PARTS = Object.freeze(['./data/buffalo-map.part1.json', './data/buffalo-map.part2.json']);

export function stitchMap(p1, p2) {
  if (!p1 || !Array.isArray(p1.nodes) || !Array.isArray(p1.edges) || !Array.isArray(p2?.edges)) throw new Error('map pack: missing part');
  if (p1.edges.length !== p1.edgeSplit) throw new Error('map pack: part 1 truncated');
  const { edgeSplit, edgeCount, parts, ...map } = p1;
  map.edges = p1.edges.concat(p2.edges);
  if (map.edges.length !== edgeCount) throw new Error(`map pack: expected ${edgeCount} edges, got ${map.edges.length}`);
  return map;
}

export function splitMap(map) {
  const edgeSplit = Math.ceil(map.edges.length * 0.4); // part1 also carries the nodes
  const p1 = { ...map, edges: map.edges.slice(0, edgeSplit), edgeSplit, edgeCount: map.edges.length, parts: 2 };
  const p2 = { edges: map.edges.slice(edgeSplit) };
  return [p1, p2];
}

/** Browser loader: fetch both parts in parallel and stitch. */
export async function loadMapPack(fetchFn = fetch) {
  const [a, b] = await Promise.all(MAP_PARTS.map(async (u) => {
    const r = await fetchFn(u);
    if (!r.ok) throw new Error(`map pack: ${u} → HTTP ${r.status}`);
    return r.json();
  }));
  return stitchMap(a, b);
}

/** Finish roads, normalize highway lanes / medians, and build the colourful land layer.
 *  Called by the game after loadMapPack / stitchMap so the shipped pack stays 1:1. */
export function isBigMap(map) {
  return !!(map && (map.format === 'hbh-bigmap' || map.v === 3 || (map.packId && String(map.packId).startsWith('bigmap'))));
}

export function polishMap(map) {
  if (!map || map._polished) return map;
  if (isBigMap(map)) {
    // Skip connectMap cul-de-sac bulbs (~26k nodes / 530 ms on the metro).
    // installRoutable with the pack's precomputed SCC must run before any node appends.
    map.highway = installHighwayLayout(map);
    installRoutable(map, { precomputed: map.precomputed });
    if (!map.flips) placeFlipsCorner(map);
    map._polished = true;
    return map;
  }
  map.connect = connectMap(map);
  map.highway = installHighwayLayout(map);
  map.color = buildMapColor(map);
  installRoutable(map);
  placeFlipsCorner(map);
  map._polished = true;
  return map;
}
