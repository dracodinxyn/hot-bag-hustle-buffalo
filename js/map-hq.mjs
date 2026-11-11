/**
 * Headquarters site: a single lat/lon constant, snapped at load to the
 * nearest valid garage-like node (main SCC, local/service road, not a
 * landmark). Do not hand-edit the map JSON — a bigger pack reuses this.
 *
 * Default pin is Buffalo's Old First Ward, Ohio St / South Park / Mackinaw,
 * by the grain elevators — not Niagara Square / City Hall.
 */
import { projectLonLat } from './graph.mjs';
import { nodesInAABB } from './spatial.mjs';

/** Target pin: Old First Ward near the elevators (Ohio St / South Park). */
export const HQ_LAT = 42.870;
export const HQ_LON = -78.866;
/** Bump if HQ moves again so parked-car migration can re-run. */
export const HQ_SITE_V = 1;
/** Pack-shipped City Hall / Niagara Square node (v2 buffalo pack). Used only to migrate old saves. */
export const PACK_HQ_FALLBACK = 13866;

export function nodeLatLon(map, i) {
  const n = map.nodes[i];
  if (!n || !map.origin) return null;
  const sign = map.yDown ? -1 : 1;
  return {
    lat: map.origin.lat + sign * n.y / map.metersPerDeg.lat,
    lon: map.origin.lon + n.x / map.metersPerDeg.lon,
  };
}

function incidentHw(map) {
  const sets = Array.from({ length: map.nodes.length }, () => null);
  for (const e of map.edges) {
    const hw = e.hw || 'residential';
    (sets[e.a] ||= new Set()).add(hw);
    (sets[e.b] ||= new Set()).add(hw);
  }
  return sets;
}

function poiMinDist(map, x, y) {
  let bd = Infinity;
  for (const p of map.pois || []) {
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bd) bd = d;
  }
  return bd;
}

const HIGHWAYISH = new Set(['motorway', 'trunk', 'motorway_link', 'trunk_link', 'primary', 'primary_link', 'secondary_link', 'tertiary_link']);
const SERVICE = new Set(['service']);

/**
 * Pick a driveable HQ node near (lat, lon). Prefers a service-road lot
 * (garage / industrial alley) in the main SCC, avoids highways and
 * storefront POIs, and will not stay at the pack's City Hall node.
 */
export function pickHqNode(map, lat = HQ_LAT, lon = HQ_LON) {
  const xy = projectLonLat(map, lat, lon);
  const R = map.routable;
  const packHq = Number.isInteger(map.packHq) ? map.packHq : (Number.isInteger(map.hq) ? map.hq : PACK_HQ_FALLBACK);
  const hwOf = incidentHw(map);
  const radii = [400, 800, 1600, 4000, 12000];
  let best = -1, bestScore = Infinity, bestD = Infinity;

  const consider = (i) => {
    if (i === packHq) return;
    if (R) {
      if (R.inMain && !R.inMain[i]) return;
      if (R.isLocal && !R.isLocal[i]) return;
    }
    const n = map.nodes[i];
    if (!n) return;
    const d = Math.hypot(n.x - xy.x, n.y - xy.y);
    const hws = hwOf[i] || new Set();
    for (const h of hws) if (HIGHWAYISH.has(h)) return;
    let score = d;
    const hasService = [...hws].some((h) => SERVICE.has(h));
    const onlyService = hasService && [...hws].every((h) => SERVICE.has(h));
    if (hasService) score -= 80;
    if (onlyService) score -= 40;
    if (poiMinDist(map, n.x, n.y) < 25) score += 200;
    if (score < bestScore) { bestScore = score; best = i; bestD = d; }
  };

  // Use the full node grid (not the drop grid): HQ is removed from drops after
  // we pick it, and a forced re-pick must still find the same lot.
  const grid = R?.nodeGrid || map.nodeGrid;
  if (grid) {
    for (const maxD of radii) {
      const ids = nodesInAABB(grid, map, xy.x - maxD, xy.y - maxD, xy.x + maxD, xy.y + maxD);
      for (const i of ids) consider(i);
      if (best >= 0 && bestD <= maxD) break;
    }
  } else {
    const N = map.nodes.length;
    for (let i = 0; i < N; i++) consider(i);
  }
  return best >= 0 ? best : (R ? packHq : map.hq);
}

/**
 * Snap map.hq to the First Ward garage pin. Remembers the shipped pack
 * index as map.packHq for save migration. Strips the new HQ from the
 * drop/pickup index so deliveries never target the lot.
 */
export function placeHeadquarters(map, opts = {}) {
  if (!map) return null;
  if (Number.isInteger(map.packHq) === false) {
    map.packHq = Number.isInteger(map.hq) ? map.hq : PACK_HQ_FALLBACK;
  }
  if (map._hqPlaced && Number.isInteger(map.hq) && map.hq !== map.packHq && !opts.force) {
    return map.hq;
  }
  const lat = opts.lat ?? HQ_LAT, lon = opts.lon ?? HQ_LON;
  const ni = pickHqNode(map, lat, lon);
  if (Number.isInteger(ni) && ni >= 0) map.hq = ni;
  // Never allow HQ as a drop/pick node.
  const R = map.routable;
  if (R) {
    if (R.isDrop && R.isDrop[map.hq]) {
      R.isDrop[map.hq] = 0;
      if (Array.isArray(R.dropNodes)) R.dropNodes = R.dropNodes.filter((i) => i !== map.hq);
    }
    R.hq = map.hq;
    R.packHq = map.packHq;
  }
  map._hqPlaced = true;
  return map.hq;
}

/**
 * Existing saves: cars sitting idle / parked at the old City Hall HQ
 * relocate to the new lot. Mid-route cars that happen to be passing
 * Niagara Square are left alone. Safe to call every boot; runs once
 * per HQ_SITE_V.
 */
export function migrateParkedCarsToHq(S, map) {
  if (!S || !map) return 0;
  if ((S.hqSite | 0) >= HQ_SITE_V) return 0;
  const oldId = Number.isInteger(map.packHq) ? map.packHq : PACK_HQ_FALLBACK;
  const oldNode = map.nodes[oldId];
  const neu = map.nodes[map.hq];
  let n = 0;
  if (neu && oldId !== map.hq) {
    for (const c of S.cars || []) {
      const midRoute = c.trip && !c.trip.settled && (c.st === 'toPick' || c.st === 'toDrop' || (c.wp && c.wp.length));
      if (midRoute) continue;
      const atOldNode = Number.isInteger(c.node) && c.node === oldId;
      const atOldXY = oldNode && Number.isFinite(c.x) && Number.isFinite(c.y)
        && Math.hypot(c.x - oldNode.x, c.y - oldNode.y) < 30;
      if (!atOldNode && !atOldXY) continue;
      c.node = map.hq;
      c.x = neu.x;
      c.y = neu.y;
      if (!c.trip || c.trip.settled || c.st === 'idle') {
        c.wp = []; c.path = null; c.edgePath = null;
      }
      n++;
    }
  }
  S.hqSite = HQ_SITE_V;
  return n;
}

export const HQ_MOM_LINE = 'I rented you a garage next to the grain elevators. It smells like Cheerios. You’re welcome.';
