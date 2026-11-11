import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { planesAt, runwayEnds, activeEnd, arrival, departure, nextEvents, CYCLE_MS, T, GLIDE_DEG, bearing, approachLine } from '../js/planes.mjs';

const CORE = new URL('../data/bigmap/core.json', import.meta.url);
const AIRPORT = fs.existsSync(CORE) ? JSON.parse(fs.readFileSync(CORE)).airport : {
  runways: [{ ref: '05/23', width: 45.7, ends: [{ id: '05', x: 5569.5, y: -1790.7, thresholdM: 162.9 }, { id: '23', x: 7434.6, y: -3718.6, thresholdM: 221 }] },
    { ref: '14/32', width: 45.7, ends: [{ id: '14', x: 5568.8, y: -3528.1, thresholdM: 97.5 }, { id: '32', x: 7317.7, y: -2231.3, thresholdM: 219.5 }] }],
};
const perp = (end, p) => { const dx = end.ex - end.x, dy = end.ey - end.y, L = Math.hypot(dx, dy); return Math.abs(((p.x - end.x) * dy - (p.y - end.y) * dx) / L); };
const along = (end, p) => { const dx = end.ex - end.x, dy = end.ey - end.y, L = Math.hypot(dx, dy); return ((p.x - end.x) * dx + (p.y - end.y) * dy) / L; };

test('BUF has runways 05/23 and 14/32 with true headings close to FAA (44/224/127/307)', () => {
  const ends = runwayEnds(AIRPORT);
  const want = { '05': 44, '23': 224, '14': 127, '32': 307 };
  assert.equal(ends.length, 4);
  for (const e of ends) assert.ok(Math.abs(((e.hdg - want[e.id] + 540) % 360) - 180) < 2.5, `${e.id} hdg ${e.hdg}`);
});

test('approach flies the extended centreline on a descending 3° glide slope', () => {
  for (const end of runwayEnds(AIRPORT)) {
    let prevAlt = Infinity, prevAlong = -Infinity;
    for (let s = T.approach[0]; s < T.approach[1]; s += 0.5) {
      const p = arrival(end, s);
      assert.equal(p.phase, 'approach');
      assert.ok(perp(end, p) < 0.5, 'on centreline');
      assert.ok(p.alt <= prevAlt && p.alt >= 0, 'descending');
      assert.ok(along(end, p) > prevAlong, 'moving toward the runway');
      assert.ok(Math.abs(p.alt - Math.tan(GLIDE_DEG * Math.PI / 180) * (end.threshold + 300 - along(end, p))) < 0.5);
      assert.ok(Math.abs(p.hdg - end.hdg) < 1e-6);
      prevAlt = p.alt; prevAlong = along(end, p);
    }
    const td = arrival(end, T.rollout[0]);
    assert.equal(td.alt, 0);
    assert.ok(along(end, td) > end.threshold && along(end, td) < end.length, 'touchdown on the runway past the threshold');
  }
});

test('rollout stays on the runway and slows down; departure rolls then climbs', () => {
  for (const end of runwayEnds(AIRPORT)) {
    let last = null, lastStep = Infinity;
    for (let s = T.rollout[0]; s < T.rollout[1]; s += 1) {
      const p = arrival(end, s);
      assert.equal(p.alt, 0);
      const a = along(end, p);
      assert.ok(a >= 0 && a <= end.length);
      if (last != null) { assert.ok(a - last <= lastStep + 1e-6, 'decelerating'); lastStep = a - last; }
      last = a;
    }
    let prevAlt = -1;
    for (let s = T.roll[0]; s < T.climb[1]; s += 0.5) {
      const p = departure(end, s);
      if (p.phase === 'roll') { assert.equal(p.alt, 0); assert.ok(along(end, p) <= end.length, 'lifts off before the runway ends'); }
      if (p.phase === 'climb') { assert.ok(p.alt >= prevAlt, 'climbing'); prevAlt = p.alt; assert.ok(perp(end, p) < 0.5); }
      assert.ok(p.scale >= 1);
    }
    assert.ok(prevAlt > 500, 'well up by the end of the climb');
  }
});

test('never two planes on the runway at once (20 minutes at 0.5 s)', () => {
  const t0 = Date.UTC(2026, 10, 11, 20, 0, 0);
  for (let t = t0; t < t0 + 20 * 60_000; t += 500) {
    const ps = planesAt(AIRPORT, t);
    const onRunway = ps.filter((p) => p.alt === 0 && (p.phase === 'rollout' || p.phase === 'roll' || p.phase === 'lineup'));
    assert.ok(onRunway.length <= 1, `t=${t}: ${onRunway.map((p) => p.phase)}`);
    for (const p of ps) for (const k of ['x', 'y', 'hdg', 'rot', 'alt', 'scale']) assert.ok(Number.isFinite(p[k]), k);
  }
});

test('a landing and a take-off every cycle; deterministic; flows rotate across all ends', () => {
  const t0 = 1_800_000_000_000;
  assert.deepEqual(planesAt(AIRPORT, t0 + 12_345), planesAt(AIRPORT, t0 + 12_345));
  const seen = new Set();
  for (let k = 0; k < 400; k++) {
    const t = t0 + k * CYCLE_MS;
    seen.add(activeEnd(AIRPORT, t).id);
    const phases = new Set();
    for (let s = 0; s < 90; s += 1) for (const p of planesAt(AIRPORT, t + s * 1000)) phases.add(p.kind + ':' + p.phase);
    for (const ph of ['arrival:approach', 'arrival:rollout', 'departure:roll', 'departure:climb']) assert.ok(phases.has(ph), ph);
  }
  assert.deepEqual([...seen].sort(), ['05', '14', '23', '32']);
});

test('nextEvents counts down to touchdown and lift-off; approachLine ends at touchdown', () => {
  const t = 1_800_000_000_000 - (1_800_000_000_000 % CYCLE_MS);
  const ev = nextEvents(AIRPORT, t + 10_000);
  assert.equal(ev.touchdownIn, T.rollout[0] - 10);
  assert.equal(ev.liftoffIn, T.climb[0] - 10);
  const end = runwayEnds(AIRPORT)[0];
  const [ax, ay, bx, by] = approachLine(end);
  assert.ok(Math.abs(bearing(ax, ay, bx, by) - end.hdg) < 1e-6);
});
