/**
 * Road model from OSM tags (R8). Pure functions shared by rendering, ambient traffic and tests.
 *
 * Per-edge tags (see tools/enrich-map.mjs): hw (highway), ow (1 a→b only, -1 b→a only, 0 both),
 * lf/lb (lanes a→b / b→a), ct (centre turn lane), r (route ref), br/tn (bridge/tunnel), ly, lm, w, ms.
 *
 * FALLBACKS when OSM has no lanes tag (documented in README):
 *   motorway        oneway 2 lanes (two-way 2+2)     trunk      oneway 2 (two-way 2+2)
 *   primary         oneway 2, two-way 1+1             secondary  oneway 2, two-way 1+1
 *   tertiary/other  oneway 1, two-way 1+1             *_link     1 lane, service 1 narrow lane each way
 * Speed fallbacks (mph) when OSM has no maxspeed: motorway 55, trunk 45, *_link 35, primary 30,
 * secondary 30, tertiary 30, unclassified 30, residential 25, living_street 15, service 10.
 *
 * Geometry: world units are map metres, but lanes are DRAWN at LANE_W (≈2.1× a real 3.4 m lane)
 * so the exaggerated car sprites fit their lanes. Right-hand traffic: lane 0 is the leftmost
 * (next to the centre line on two-way roads), the highest lane index is the curb lane.
 */
import { parseMaxspeed } from './clock-road.mjs';

export const LANE_W = 7;
export const REAL_LANE_M = 3.4;
export const MPH = 0.44704;

export const ROAD_RANK = Object.freeze({
  motorway: 9, trunk: 8, primary: 7, motorway_link: 6, trunk_link: 6, secondary: 6, primary_link: 5,
  tertiary: 5, secondary_link: 4, tertiary_link: 4, unclassified: 3, residential: 2, living_street: 1, service: 1,
});
export const FALLBACK_MPH = Object.freeze({
  motorway: 55, trunk: 45, motorway_link: 35, trunk_link: 35, primary_link: 30, secondary_link: 30, tertiary_link: 30,
  primary: 30, secondary: 30, tertiary: 30, unclassified: 30, residential: 25, living_street: 15, service: 10,
});
const FREEWAY = new Set(['motorway', 'trunk']);
const RAMP = new Set(['motorway_link', 'trunk_link']);

export const rank = (e) => ROAD_RANK[e?.hw] ?? 2;
export const isFreeway = (e) => FREEWAY.has(e?.hw);
export const isRamp = (e) => RAMP.has(e?.hw);

/** Parse OSM way tags into lanes along the way (f) / against it (b). null = no lane tags. */
export function osmWayLanes(t) {
  const int = (v) => { const n = parseInt(String(v ?? '').split(';')[0], 10); return Number.isFinite(n) && n > 0 && n < 12 ? n : null; };
  const ow = t.oneway === 'yes' || t.oneway === '1' || t.oneway === 'true' || t.oneway === '-1' || t.junction === 'roundabout' || t.highway === 'motorway' || (t.highway === 'motorway_link' && t.oneway !== 'no');
  const rev = t.oneway === '-1';
  const total = int(t.lanes), fw = int(t['lanes:forward']), bw = int(t['lanes:backward']), both = int(t['lanes:both_ways']);
  if (ow) { const n = fw || total; if (!n) return null; return rev ? { f: 0, b: n } : { f: n, b: 0 }; }
  if (fw || bw) return { f: fw || Math.max(1, (total || 2) - (bw || 0) - (both || 0)), b: bw || Math.max(1, (total || 2) - (fw || 0) - (both || 0)), ct: both ? 1 : 0 };
  if (total) { const rest = total - (both || 0); if (rest < 2) return { f: 1, b: 1, ct: both ? 1 : 0 }; return { f: Math.ceil(rest / 2), b: Math.floor(rest / 2), ct: both ? 1 : 0 }; }
  return null;
}

/** Lanes per travel direction. f = a→b, b = b→a. Always consistent with `ow`. */
export function edgeLanes(e) {
  if (!e) return { f: 1, b: 1, ct: 0, src: 'inferred' };
  const ow = e.ow | 0;
  if (Number.isInteger(e.lf) || Number.isInteger(e.lb)) {
    let f = Math.max(0, e.lf | 0), b = Math.max(0, e.lb | 0);
    if (ow === 1) { f = Math.max(1, f || b); b = 0; } else if (ow === -1) { b = Math.max(1, b || f); f = 0; } else { f = Math.max(1, f); b = Math.max(1, b); }
    return { f: Math.min(f, 6), b: Math.min(b, 6), ct: e.ct ? 1 : 0, src: 'osm' };
  }
  const hw = e.hw || 'residential';
  const one = hw === 'motorway' || hw === 'trunk' || hw === 'primary' || hw === 'secondary' ? 2 : 1;
  const two = hw === 'motorway' || hw === 'trunk' ? 2 : 1;
  if (ow === 1) return { f: one, b: 0, ct: 0, src: 'inferred' };
  if (ow === -1) return { f: 0, b: one, ct: 0, src: 'inferred' };
  return { f: two, b: two, ct: 0, src: 'inferred' };
}
/** Lanes for travel direction dir (+1 a→b, -1 b→a). 0 = not allowed (one-way). */
export function lanesFor(e, dir) { const l = edgeLanes(e); return dir === 1 ? l.f : l.b; }
export function allowed(e, dir) { return lanesFor(e, dir) > 0; }

export function laneWidth(e) {
  const hw = e?.hw;
  return hw === 'service' || hw === 'living_street' ? LANE_W * 0.8 : isFreeway(e) ? LANE_W * 1.08 : LANE_W;
}
/** Drawn road width in world units (lanes + centre turn lane + freeway shoulders). */
export function roadWidth(e) {
  const l = edgeLanes(e), w = laneWidth(e);
  return (l.f + l.b + l.ct) * w + (isFreeway(e) ? w * 0.7 : isRamp(e) ? w * 0.3 : 0);
}
/** Signed perpendicular offset (to the RIGHT of travel) of lane `lane` for travel dir on edge e. */
export function laneOffset(e, dir, lane) {
  const l = edgeLanes(e), w = laneWidth(e), n = dir === 1 ? l.f : l.b;
  const k = Math.max(0, Math.min(Math.max(0, n - 1), lane | 0));
  let off;
  if (l.f && l.b) off = (l.ct ? w / 2 : 0) + (k + 0.5) * w; // two-way: right of the centre line
  else off = (k + 0.5 - n / 2) * w; // one-way: lanes centred on the (possibly shifted) way
  const sh = e?.sh || 0;
  return off + (dir === 1 ? sh : -sh);
}
/** Right-hand unit normal of travel from A to B in screen space (y down). */
export function rightNormal(ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1;
  return { x: -dy / L, y: dx / L };
}

/** Posted (or fallback) limit for travel dir. {mps, mph, source:'osm'|'fallback'} */
export function speedLimit(e, dir = 1) {
  const tags = e?.ms || {};
  const raw = tags[dir === 1 ? 'maxspeed:forward' : 'maxspeed:backward'] ?? tags.maxspeed;
  const v = raw != null ? parseMaxspeed(raw) : null;
  if (Number.isFinite(v) && v > 0) return { mps: v, mph: Math.round(v / MPH / 5) * 5, source: 'osm' };
  const mph = FALLBACK_MPH[e?.hw] ?? 25;
  return { mps: mph * MPH, mph, source: 'fallback' };
}

/** Road styling bucket. */
export function roadStyle(e) {
  const hw = e?.hw;
  if (FREEWAY.has(hw)) return { fill: '#5d626c', casing: '#1a2540', edge: '#e9edf2', kind: 'freeway' };
  if (RAMP.has(hw)) return { fill: '#565b64', casing: '#1a2540', edge: '#d8dde4', kind: 'ramp' };
  if (hw === 'primary' || hw === 'secondary' || hw === 'primary_link' || hw === 'secondary_link') return { fill: '#454951', casing: '#17191d', kind: 'arterial' };
  if (hw === 'tertiary' || hw === 'tertiary_link' || hw === 'unclassified') return { fill: '#3e4249', casing: '#17191d', kind: 'collector' };
  if (hw === 'service' || hw === 'living_street') return { fill: e.al ? '#4a4236' : '#34373d', casing: '#1b1d21', kind: 'service' };
  return { fill: '#3a3e46', casing: '#1b1d21', kind: 'local' };
}
/** Whether centre/lane paint is drawn (real Buffalo side streets are mostly unpainted). */
export function hasPaint(e) {
  if (!e || e.lm === 0) return false;
  if (rank(e) >= 4) return true;
  const l = edgeLanes(e);
  return l.src === 'osm' && l.f + l.b >= 3;
}
/** Display ref for shields: {text, kind:'interstate'|'us'|'state'|'county'}. */
export function routeShield(ref) {
  const m = /^(I|US|NY|CR)\s*-?\s*(\w+)/i.exec(String(ref || ''));
  if (!m) return null;
  const k = m[1].toUpperCase();
  return { text: m[2], kind: k === 'I' ? 'interstate' : k === 'US' ? 'us' : k === 'NY' ? 'state' : 'county' };
}
