import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { loadBigMap, dirFetch, decodeCore, decodeTile, TileStore, resolveSavedCar, nearestNodeBig, zoneOfNode, NODE_FLAG } from '../js/bigmap-load.mjs';
import { deltaEncode, deltaDecode, rleEncode, rleDecode, sparseEncode, sparseDecode, encodePath, decodePath } from '../js/bigmap-codec.mjs';

const DIR = fileURLToPath(new URL('../data/bigmap/', import.meta.url));
const OLD = fileURLToPath(new URL('../data/buffalo-map.part1.json', import.meta.url)); // v2 pack, same projection
const fetchFn = await dirFetch(DIR);
const MAP = await loadBigMap({ base: '', fetchFn });
const QA = JSON.parse(fs.readFileSync(DIR + 'qa.json'));

test('codecs round-trip', () => {
  const a = [5, -3, 1e6, 0, 0, 0, 7];
  assert.deepEqual([...deltaDecode(deltaEncode(a))], a);
  assert.deepEqual([...rleDecode(rleEncode(a), a.length)], a);
  assert.deepEqual(sparseDecode(sparseEncode(a), a.length), a);
  const p = [10.1, -20.2, 11.3, -19.9, 1000, 2000];
  assert.deepEqual([...decodePath(encodePath(p, 5, 5), 5, 5)].map((v) => Math.round(v * 10) / 10), p);
});

test('core decodes to the MAP shape the game uses', () => {
  assert.equal(MAP.nodes.length, QA.roads.nodes);
  assert.equal(MAP.edges.length, QA.roads.edges);
  assert.ok(MAP.nodes.length > 100_000 && MAP.edges.length > 120_000);
  assert.equal(MAP.yDown, true);
  for (const k of ['hq', 'rival']) assert.ok(Number.isInteger(MAP[k]) && MAP[k] < MAP.nodes.length);
  const HW = new Set(['motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary', 'tertiary_link', 'unclassified', 'residential', 'living_street', 'service']);
  for (let i = 0; i < MAP.edges.length; i += 7) {
    const e = MAP.edges[i];
    assert.ok(e.a >= 0 && e.b >= 0 && e.a < MAP.nodes.length && e.b < MAP.nodes.length && e.a !== e.b);
    assert.ok(HW.has(e.hw)); assert.ok([0, 1, -1].includes(e.ow)); assert.ok(e.l >= 0);
    if (e.lf != null) { if (e.ow === 1) assert.equal(e.lb, 0); if (e.ow === -1) assert.equal(e.lf, 0); }
  }
  for (const n of MAP.nodes.slice(0, 5000)) assert.ok(n.x >= MAP.bounds.minX - 0.1 && n.x <= MAP.bounds.maxX + 0.1 && n.y >= MAP.bounds.minY - 0.1 && n.y <= MAP.bounds.maxY + 0.1);
  assert.match(MAP.attribution.text, /OpenStreetMap/);
});

test('same projection as the shipped v2 Buffalo pack (saves line up)', { skip: !fs.existsSync(OLD) }, () => {
  const old = JSON.parse(fs.readFileSync(OLD));
  assert.deepEqual(MAP.origin, old.origin);
  assert.deepEqual(MAP.metersPerDeg, old.metersPerDeg);
  assert.equal(old.yDown, true);
  // old bbox sits inside the new one
  assert.ok(MAP.bounds.minX < old.bounds.minX && MAP.bounds.maxX > old.bounds.maxX && MAP.bounds.minY < old.bounds.minY && MAP.bounds.maxY > old.bounds.maxY);
});

test('old saved car positions resolve onto a nearby main-network street', { skip: !fs.existsSync(OLD) }, () => {
  const old = JSON.parse(fs.readFileSync(OLD));
  let far = 0; const step = Math.floor(old.nodes.length / 400);
  for (let i = 0; i < old.nodes.length; i += step) {
    const car = { node: i, x: old.nodes[i].x, y: old.nodes[i].y, path: [1, 2], edgePath: [3], wp: [[0, 0]], pathI: 1 };
    assert.equal(resolveSavedCar(MAP, car, 'buffalo-v2'), true);
    assert.ok(MAP.nodeFlags[car.node] & NODE_FLAG.MAIN);
    assert.deepEqual([car.path, car.edgePath, car.wp.length, car.pathI], [null, null, 0, 0]);
    if (Math.hypot(car.x - old.nodes[i].x, car.y - old.nodes[i].y) > 150) far++;
  }
  assert.ok(far <= 8, `${far} of ~400 old positions snapped >150 m away`); // dropped driveways/parking aisles only
  const same = { node: MAP.hq, x: 1, y: 2 };
  assert.equal(resolveSavedCar(MAP, same, MAP.packId), false);
});

test('HQ is the Old First Ward garage: ~42.870,-78.866, main SCC, local/service street, in Buffalo', () => {
  const n = MAP.nodes[MAP.hq];
  const lat = MAP.origin.lat - n.y / MAP.metersPerDeg.lat, lon = MAP.origin.lon + n.x / MAP.metersPerDeg.lon;
  const d = Math.hypot((lat - 42.870) * MAP.metersPerDeg.lat, (lon + 78.866) * MAP.metersPerDeg.lon);
  assert.ok(d < 150, `HQ ${d.toFixed(0)} m from target`);
  assert.ok(MAP.nodeFlags[MAP.hq] & NODE_FLAG.MAIN);
  const hws = MAP.edges.filter((e) => e.a === MAP.hq || e.b === MAP.hq).map((e) => e.hw);
  assert.ok(hws.some((h) => ['residential', 'living_street', 'unclassified', 'service'].includes(h)), hws.join());
  assert.equal(zoneOfNode(MAP, MAP.hq).name, 'Buffalo');
});

test('precomputed routable data matches the flags and an independent SCC', () => {
  const P = MAP.precomputed;
  assert.equal(P.comp.length, MAP.nodes.length);
  assert.ok(P.mainSize / MAP.nodes.length > 0.98, `main SCC ${(100 * P.mainSize / MAP.nodes.length).toFixed(2)}%`);
  for (const i of P.dropNodes) assert.equal(P.comp[i], P.main);
  // independent Kosaraju on the decoded edges
  const N = MAP.nodes.length, adj = Array.from({ length: N }, () => []), radj = Array.from({ length: N }, () => []);
  for (const e of MAP.edges) { if (e.ow !== -1) { adj[e.a].push(e.b); radj[e.b].push(e.a); } if (e.ow !== 1) { adj[e.b].push(e.a); radj[e.a].push(e.b); } }
  const fwd = new Uint8Array(N), bwd = new Uint8Array(N);
  const bfs = (g, s, seen) => { const st = [s]; seen[s] = 1; while (st.length) { const u = st.pop(); for (const v of g[u]) if (!seen[v]) { seen[v] = 1; st.push(v); } } };
  bfs(adj, MAP.hq, fwd); bfs(radj, MAP.hq, bwd);
  let mism = 0; for (let i = 0; i < N; i++) if (!!(fwd[i] && bwd[i]) !== !!(MAP.nodeFlags[i] & NODE_FLAG.MAIN)) mism++;
  assert.equal(mism, 0);
});

test('every POI is snapped to a drop node in the main SCC within 250 m', () => {
  assert.ok(MAP.pois.length > 2000);
  for (const p of MAP.pois) {
    assert.ok(MAP.nodeFlags[p.node] & NODE_FLAG.DROP);
    assert.ok(MAP.nodeFlags[p.sccNode] & NODE_FLAG.MAIN);
    const n = MAP.nodes[p.node]; assert.ok(Math.hypot(n.x - p.x, n.y - p.y) <= 250.5);
  }
  assert.ok(MAP.stats.foodish > 1000);
});

test('coverage: every requested town is in the pack with streets, drops and stores', () => {
  const want = ['Buffalo', 'City of Tonawanda', 'Town of Tonawanda', 'North Tonawanda', 'Kenmore', 'Amherst', 'Williamsville', 'Clarence', 'Cheektowaga',
    'Buffalo Niagara International Airport (BUF)', 'Depew', 'Lancaster', 'Lancaster Village', 'West Seneca', 'Lackawanna', 'Orchard Park', 'Hamburg', 'Sloan', 'Grand Island'];
  const zones = new Map(MAP.zones.map((z) => [z.name, z]));
  for (const name of want) {
    const z = zones.get(name); assert.ok(z, `zone ${name}`);
    const drops = MAP.dropNodes.filter((i) => MAP.nodeZone[i] === z.id).length;
    assert.ok(drops >= 20, `${name}: ${drops} drop nodes`);
  }
  for (const name of ['Clarence', 'Clarence Center', 'North Tonawanda', 'Williamsville', 'Depew', 'Lackawanna']) assert.ok(MAP.places.some((p) => p.name === name), `label ${name}`);
});

test('airport: BUF runways 05/23 and 14/32 inside the BUF zone', () => {
  assert.equal(MAP.airport.iata, 'BUF');
  assert.deepEqual(MAP.airport.runways.map((r) => r.ref).sort(), ['05/23', '14/32']);
  const z = MAP.zones.find((q) => q.kind === 'airport');
  for (const r of MAP.airport.runways) {
    assert.ok(Math.abs(r.length - r.publishedLength) < 30);
    const mid = { x: (r.ends[0].x + r.ends[1].x) / 2, y: (r.ends[0].y + r.ends[1].y) / 2 };
    const n = nearestNodeBig(MAP, mid.x, mid.y, () => true);
    assert.ok(n != null);
    assert.ok(mid.x > MAP.airport.bbox.minX && mid.x < MAP.airport.bbox.maxX && mid.y > MAP.airport.bbox.minY && mid.y < MAP.airport.bbox.maxY);
  }
  assert.ok(z && Number.isInteger(MAP.airport.terminalNode));
});

test('tiles load lazily by viewport with an LRU cap', async () => {
  const store = new TileStore(MAP.tileInfo, async (rel) => (await fetchFn(rel)).json(), { maxTiles: 6 });
  assert.equal(store.cache.size, 0);
  const a = MAP.airport.bbox;
  const tiles = await store.ensureView(a.minX, a.minY, a.maxX, a.maxY, 0);
  assert.ok(tiles.length >= 2 && tiles.length <= 6);
  assert.ok(tiles.some((t) => t.polys.some((p) => p.k === 'runway' || p.k === 'apron') || t.lines.some((l) => l.k === 'runway' || l.k === 'taxiway')), 'airport geometry present');
  assert.equal(store.visible(a.minX, a.minY, a.maxX, a.maxY).length, tiles.length);
  await store.ensureView(MAP.bounds.minX, MAP.bounds.minY, MAP.bounds.minX + 9000, MAP.bounds.minY + 9000, 0);
  assert.ok(store.cache.size <= 6);
  const again = await Promise.all([store.load(tiles[0].key), store.load(tiles[0].key)]);
  assert.equal(again[0], again[1]);
  // lake + river show up as water near downtown / the Niagara River
  const hq = MAP.nodes[MAP.hq];
  const near = await store.ensureView(hq.x - 3000, hq.y - 3000, hq.x + 3000, hq.y + 3000, 0);
  assert.ok(near.some((t) => t.polys.some((p) => p.k === 'water')));
});

test('size budget: core < 3 MB gzipped, every tile small', () => {
  const core = fs.readFileSync(DIR + 'core.json');
  const gz = zlib.gzipSync(core, { level: 9 }).length;
  assert.ok(gz < 3 * 1024 * 1024, `core gzip ${gz}`);
  for (const [c, r, bytes, g] of MAP.tileInfo.index) { assert.ok(g < 150_000, `tile ${c}_${r} ${g}`); assert.ok(fs.existsSync(DIR + `tiles/${c}_${r}.json`)); }
  const t = decodeTile(JSON.parse(fs.readFileSync(DIR + `tiles/${MAP.tileInfo.index[0][0]}_${MAP.tileInfo.index[0][1]}.json`)));
  assert.ok(Array.isArray(t.polys) && Array.isArray(t.lines));
});

test('decodeCore rejects foreign or truncated packs', () => {
  assert.throws(() => decodeCore({ v: 2 }), /v3/);
  const core = JSON.parse(fs.readFileSync(DIR + 'core.json'));
  core.nodes.x = core.nodes.x.slice(0, 10);
  assert.throws(() => decodeCore(core), /truncated/);
});
