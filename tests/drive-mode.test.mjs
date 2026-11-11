import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadBuffaloMap } from './upstream-0.7.3/load-map.mjs';
import { polishMap } from '../js/map-load.mjs';
import { HQ_LAT, HQ_LON } from '../js/map-hq.mjs';
import { projectLonLat } from '../js/graph.mjs';
import {
  canDrive, startDrive, stepDrive, applyDrivePose, seedPedestrians,
  manualPayout, driveIntroText, DRIVE_PAY_MUL, nearestRoad,
} from '../js/drive-mode.mjs';
import { inFlipsQuietZone } from '../js/flips-corner.mjs';

const MAP = polishMap(loadBuffaloMap());
const hq = MAP.nodes[MAP.hq];

test('drive mode is optional, forgiving, and pays +50% with a fast tip', () => {
  assert.equal(DRIVE_PAY_MUL, 1.5);
  const now = 1_000_000;
  const pay = manualPayout(100, { expectedAt: now + 1000, startAt: now, startDist: 400 }, now);
  assert.equal(pay.amount, 150 + Math.round(150 * 0.25));
  assert.equal(pay.fast, true);
  const slow = manualPayout(100, { expectedAt: now - 1, startAt: now - 60_000, startDist: 400 }, now);
  assert.equal(slow.amount, 150);
  assert.equal(slow.fast, false);
  assert.match(driveIntroText(), /cannot fail/i);
  assert.match(driveIntroText(), /50%/);

  const idle = { id: 1, status: 'ok', st: 'idle' };
  assert.equal(canDrive(idle), false);
  const car = { id: 2, status: 'ok', st: 'toDrop', x: hq.x, y: hq.y, ang: 0, dropNode: MAP.hq, trip: { expectedAt: now + 120000 } };
  assert.equal(canDrive(car), true);
  const D = startDrive(car, now, MAP);
  const eids = [];
  // Nearby edges for assist.
  for (let i = 0; i < MAP.edges.length; i++) {
    const e = MAP.edges[i], A = MAP.nodes[e.a], B = MAP.nodes[e.b];
    const mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2;
    if (Math.hypot(mx - hq.x, my - hq.y) < 180) eids.push(i);
  }
  // Hold gas with one-tap steer for a couple of seconds; stay near a road, never a fail state.
  for (let i = 0; i < 40; i++) {
    stepDrive(D, { throttle: 1, brake: 0, steer: 0, honk: i === 5, oneTap: true }, 0.05, MAP, { edgeIds: eids, traffic: [], pedestrians: [] });
  }
  assert.equal(D.finished, false);
  const road = nearestRoad(MAP, D.x, D.y, eids);
  assert.ok(road, 'should still be near a road');
  assert.ok(road.dist < 20 || D.offRoadT < 3, `wandered ${road?.dist} m off road`);
  applyDrivePose(car, D);
  assert.equal(car.x, D.x);
});

test('drive-mode pedestrians skip Flip’s quiet disk; bumps are comedy, not payouts', () => {
  const F = MAP.flips;
  const peds = seedPedestrians(MAP, F.mx, F.my, 10, [F.edge].filter((x) => x != null));
  for (const p of peds) {
    assert.equal(inFlipsQuietZone(MAP, p.x, p.y, 6), false, 'pedestrian spawned in the quiet disk');
  }
  const D = startDrive({ id: 9, status: 'ok', st: 'toDrop', x: hq.x, y: hq.y, ang: 0, dropNode: MAP.hq, trip: {} }, 1, MAP);
  const ev = stepDrive(D, { throttle: 0, honk: true, oneTap: true }, 0.05, MAP, {
    edgeIds: [], traffic: [{ id: 1, x: D.x, y: D.y, ang: 0, len: 5, wid: 2 }],
    pedestrians: [{ id: 1, x: D.x + 2, y: D.y, dived: false }],
  });
  const kinds = ev.map((e) => e.kind);
  assert.ok(kinds.includes('honk') || D.honks >= 1);
  // A bump / shout must never look like a cash event.
  for (const e of ev) {
    assert.equal(e.payMul == null || e.payMul === 1, true);
    assert.equal(e.cash == null, true);
  }
});
