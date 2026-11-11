import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadBuffaloMap } from './upstream-0.7.3/load-map.mjs';
import { polishMap } from '../js/map-load.mjs';
import { projectLonLat } from '../js/graph.mjs';
import {
  HQ_LAT, HQ_LON, HQ_SITE_V, PACK_HQ_FALLBACK, placeHeadquarters,
  pickHqNode, migrateParkedCarsToHq, nodeLatLon, HQ_MOM_LINE,
} from '../js/map-hq.mjs';

const RAW = loadBuffaloMap();
const MAP = polishMap(loadBuffaloMap());
const R = MAP.routable;
const ll = nodeLatLon(MAP, MAP.hq);

test('HQ is a First Ward garage lot, not City Hall', () => {
  assert.equal(RAW.hq, PACK_HQ_FALLBACK, 'shipped pack still has the City Hall index (we do not edit the JSON)');
  assert.equal(MAP.packHq, PACK_HQ_FALLBACK);
  assert.notEqual(MAP.hq, PACK_HQ_FALLBACK);
  assert.notEqual(MAP.hq, RAW.hq);
  assert.equal(R.inMain[MAP.hq], 1, 'HQ must sit in the main SCC');
  assert.equal(R.isLocal[MAP.hq], 1, 'HQ must be on a local/service road');
  assert.equal(R.isDrop[MAP.hq], 0, 'HQ must never be a drop/pick target');
  assert.ok(!R.dropNodes.includes(MAP.hq));

  const pin = projectLonLat(MAP, HQ_LAT, HQ_LON);
  const d = Math.hypot(MAP.nodes[MAP.hq].x - pin.x, MAP.nodes[MAP.hq].y - pin.y);
  assert.ok(d < 400, `HQ is ${d.toFixed(0)} m from the First Ward pin — expected < 400 m`);

  // ~2 km from Niagara Square / City Hall
  const cityHall = MAP.nodes[PACK_HQ_FALLBACK];
  const fromHall = Math.hypot(MAP.nodes[MAP.hq].x - cityHall.x, MAP.nodes[MAP.hq].y - cityHall.y);
  assert.ok(fromHall > 1500, `HQ is only ${fromHall.toFixed(0)} m from City Hall`);

  // Prefer a service lot when one is nearby (garage / industrial parking).
  const hws = new Set();
  for (const e of MAP.edges) if (e.a === MAP.hq || e.b === MAP.hq) hws.add(e.hw || 'residential');
  assert.ok([...hws].every((h) => !/motorway|trunk|primary/.test(h)), `HQ sits on ${[...hws]}`);
  assert.ok(hws.has('service') || hws.has('residential') || hws.has('unclassified'));

  console.log(`  HQ node ${MAP.hq} at ${ll.lat.toFixed(5)},${ll.lon.toFixed(5)} (${d.toFixed(0)} m from pin ${HQ_LAT},${HQ_LON}); pack HQ was ${PACK_HQ_FALLBACK}; incident ways: ${[...hws]}`);
});

test('placeHeadquarters is idempotent and generic over the lat/lon constant', () => {
  const a = MAP.hq;
  placeHeadquarters(MAP);
  placeHeadquarters(MAP, { force: true });
  assert.equal(MAP.hq, a);
  // A different pin would pick a different node (sanity for a future bigger pack).
  const other = pickHqNode(MAP, 42.93, -78.85);
  assert.notEqual(other, a);
  assert.equal(R.inMain[other], 1);
});

test('cars parked at the old City Hall HQ relocate; mid-route cars do not', () => {
  const hall = MAP.nodes[PACK_HQ_FALLBACK], lot = MAP.nodes[MAP.hq];
  const S = {
    hqSite: 0,
    cars: [
      { id: 1, node: PACK_HQ_FALLBACK, x: hall.x, y: hall.y, st: 'idle', trip: null, wp: [] },
      { id: 2, node: PACK_HQ_FALLBACK, x: hall.x, y: hall.y, st: 'toDrop', trip: { settled: false }, wp: [[0, 0, 1]] },
      { id: 3, node: MAP.hq, x: lot.x, y: lot.y, st: 'idle', trip: null },
    ],
  };
  const n = migrateParkedCarsToHq(S, MAP);
  assert.equal(n, 1);
  assert.equal(S.cars[0].node, MAP.hq);
  assert.equal(S.cars[0].x, lot.x);
  assert.equal(S.cars[1].node, PACK_HQ_FALLBACK, 'do not yank a car mid-delivery through Niagara Square');
  assert.equal(S.cars[2].node, MAP.hq);
  assert.equal(S.hqSite, HQ_SITE_V);
  assert.equal(migrateParkedCarsToHq(S, MAP), 0, 'migration is once per site version');
});

test('Mom still tells you about the Cheerios garage', () => {
  assert.match(HQ_MOM_LINE, /grain elevators/);
  assert.match(HQ_MOM_LINE, /Cheerios/);
});
