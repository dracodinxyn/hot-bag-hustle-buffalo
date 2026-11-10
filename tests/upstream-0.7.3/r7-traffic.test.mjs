import test from 'node:test';
import { loadBuffaloMap } from './load-map.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildAdjacency } from '../../js/graph.mjs';
import {
  BASE_SPEED_SCALE, TURBOS, speedScaleAt, turboMultAt, activateTurbo, grantTurbo, simSecondsBetween, pruneTurbos, ensureTurbo,
} from '../../js/turbo.mjs';
import { advanceRealWorld, ensureRuntime, initDriverLife } from '../../js/real-runtime.mjs';
import { AI_DRIVER_ID } from '../../js/ai-driver.mjs';
import { migrateSave } from '../../js/save.mjs';
import { nyLocalToUtc } from '../../js/bagel-pass.mjs';
import {
  buildSignals, signalState, proceedAt, edgeAxis, SIGNAL_CYCLE_MS, SIGNAL_GREEN_MS, SIGNAL_YELLOW_MS,
} from '../../js/signals.mjs';
import {
  createAmbient, stepAmbient, ambientPose, viewBox, edgeInBox, AMB_MAX_SPEED, AMB_STOP_M, VIEW_MARGIN_M,
} from '../../js/ambient-traffic.mjs';

const T0 = nyLocalToUtc(2026, 11, 15, 12);
const MAP = loadBuffaloMap();
const ADJ = buildAdjacency(MAP);
const H = 3600e3;

test('base driving speed is 2× real time; turbos multiply driving speed only', () => {
  const S = migrateSave(null, T0);
  assert.equal(BASE_SPEED_SCALE, 2);
  assert.equal(speedScaleAt(S, T0), 2);
  assert.equal(simSecondsBetween(S, T0, T0 + 60e3), 120, '1 real minute = 2 driving minutes');
  assert.deepEqual(Object.keys(TURBOS).sort(), ['x10-1h', 'x10-24h', 'x25-1h', 'x25-24h', 'x5-1h', 'x5-24h']);
  for (const [id, t] of Object.entries(TURBOS)) {
    assert.ok([5, 10, 25].includes(t.mult), id);
    assert.ok([H, 24 * H].includes(t.ms), id);
  }
  const cash = S.cash;
  grantTurbo(S, 'x10-1h'); assert.ok(activateTurbo(S, 'x10-1h', T0).ok);
  assert.equal(speedScaleAt(S, T0 + 1000), 20);
  assert.equal(S.cash, cash, 'turbo never touches cash');
  // trip pay is independent of scale: the game pays per trip, not per second (static check)
  const game = readFileSync(new URL('../../../js/game.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(game, /pay[^\n;]*speedScaleAt|speedScaleAt[^\n;]*pay/i);
});

test('turbo expires on the wall clock, survives reload, cannot be activated unowned', () => {
  const S = migrateSave(null, T0);
  assert.equal(activateTurbo(S, 'x5-1h', T0).ok, false, 'not owned');
  grantTurbo(S, 'x5-1h');
  assert.ok(activateTurbo(S, 'x5-1h', T0).ok);
  assert.equal(activateTurbo(S, 'x5-1h', T0).ok, false, 'used up');
  const R = migrateSave(JSON.parse(JSON.stringify(S)), T0 + 10 * 60e3); // reload
  assert.equal(turboMultAt(R, T0 + 59 * 60e3), 5);
  assert.equal(turboMultAt(R, T0 + H), 1, 'expired exactly at 1h');
  assert.equal(speedScaleAt(R, T0 + 2 * H), 2);
  pruneTurbos(R, T0 + 2 * H); assert.equal(R.econ.turbos.length, 0);
  // corrupt entries dropped
  R.econ.turbos.push({ id: 'x999', from: 0, until: 1e15 }, { id: 'x5-1h', from: 10, until: 5 });
  ensureTurbo(R); assert.equal(R.econ.turbos.length, 0);
});

test('turbos do not stack: highest active applies', () => {
  const S = migrateSave(null, T0);
  for (const id of ['x5-24h', 'x10-1h', 'x25-1h']) grantTurbo(S, id);
  activateTurbo(S, 'x5-24h', T0);
  activateTurbo(S, 'x10-1h', T0 + 10 * 60e3);
  activateTurbo(S, 'x25-1h', T0 + 20 * 60e3);
  assert.equal(turboMultAt(S, T0 + 5 * 60e3), 5);
  assert.equal(turboMultAt(S, T0 + 15 * 60e3), 10);
  assert.equal(turboMultAt(S, T0 + 30 * 60e3), 25, 'not 5×10×25');
  assert.equal(turboMultAt(S, T0 + 75 * 60e3), 25);
  assert.equal(turboMultAt(S, T0 + 81 * 60e3), 5, 'x25 over, x5-24h still running');
  assert.equal(turboMultAt(S, T0 + 25 * H), 1);
  // exact sim seconds across windows
  const expect = (10 * 60 * 5 + 10 * 60 * 10 + 60 * 60 * 25 + 10 * 60 * 5) * 2;
  assert.equal(simSecondsBetween(S, T0, T0 + 90 * 60e3), expect);
});

test('offline catch-up honors turbo windows exactly (segments never straddle a turbo edge)', () => {
  const mk = () => {
    const S = migrateSave(null, T0);
    const d = { id: 'bot', personId: AI_DRIVER_ID, q: 0.8, risk: 0.1 };
    initDriverLife(d, T0);
    S.drivers = [d];
    S.cars = [{ id: 1, m: 0, stage: 0, status: 'ok', drv: 'bot', dura: 100, x: 0, y: 0 }];
    ensureRuntime(S, T0);
    S.runtime.at = T0; S.stash.lastAccountedAt = T0;
    grantTurbo(S, 'x10-1h'); activateTurbo(S, 'x10-1h', T0 + 30 * 60e3);
    return S;
  };
  const T1 = T0 + 3 * H;
  const off = mk(); let simOff = 0; const segs = [];
  advanceRealWorld(off, T1, {
    offline: true,
    move: (c, dt, at) => { simOff += dt * speedScaleAt(off, at); segs.push([at, at + dt * 1000]); },
  });
  assert.ok(segs.length > 0, 'the robot drove');
  for (const [a, b] of segs) {
    for (const edge of [T0 + 30 * 60e3, T0 + 90 * 60e3]) assert.ok(!(a < edge && b > edge), 'no straddle');
    assert.equal(speedScaleAt(off, a), speedScaleAt(off, b - 1), 'constant scale per segment');
  }
  const exact = simSecondsBetween(off, T0, T1);
  assert.ok(Math.abs(simOff - exact) < 1e-6, `${simOff} vs ${exact}`);
  // online in 5-second steps gives the same driving time
  const on = mk(); let simOn = 0;
  for (let t = T0 + 5000; t <= T1; t += 5000) advanceRealWorld(on, t, { move: (c, dt, at) => { simOn += dt * speedScaleAt(on, at); } });
  assert.ok(Math.abs(simOn - exact) < 1e-6, `${simOn} vs ${exact}`);
  assert.equal(exact, (30 * 60 + 60 * 60 * 10 + 90 * 60) * 2);
});

test('signal cycle: deterministic wall clock, axes alternate, all-red gap', () => {
  const sig = buildSignals(MAP);
  assert.ok(sig.set.size > 20, `signals: ${sig.set.size}`);
  const node = [...sig.set][0];
  const seen = { green: 0, yellow: 0, red: 0 };
  for (let t = T0; t < T0 + SIGNAL_CYCLE_MS; t += 250) {
    const a = signalState(node, 0, t), b = signalState(node, 1, t);
    seen[a.state]++;
    assert.ok(!(a.state === 'green' && b.state === 'green'), 'never both green');
    assert.ok(!(a.state !== 'red' && b.state !== 'red'), 'one axis always red');
    assert.equal(signalState(node, 0, t + SIGNAL_CYCLE_MS * 7).state, a.state, 'periodic');
    if (a.state !== 'green') {
      assert.ok(a.nextGreenAt > t && a.nextGreenAt - t <= SIGNAL_CYCLE_MS);
      assert.equal(signalState(node, 0, a.nextGreenAt).state, 'green');
    }
  }
  assert.equal(seen.green, SIGNAL_GREEN_MS / 250);
  assert.equal(seen.yellow, SIGNAL_YELLOW_MS / 250);
  // proceedAt: non-signal nodes never wait; signal nodes wait until green
  const plain = MAP.nodes.findIndex((_, i) => !sig.set.has(i));
  assert.equal(proceedAt(sig, MAP, plain, 0, T0), T0);
  const edgeIn = MAP.edges.findIndex((e) => e.a === node || e.b === node);
  for (let t = T0; t < T0 + SIGNAL_CYCLE_MS; t += 1000) {
    const go = proceedAt(sig, MAP, node, edgeIn, t);
    assert.ok(go >= t && go - t < SIGNAL_CYCLE_MS);
    assert.equal(signalState(node, edgeAxis(MAP, edgeIn), go).state, 'green');
  }
});

test('ambient cars stop at a red light and go on green', () => {
  const map = { nodes: [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 400, y: 0 }], edges: [{ a: 0, b: 1, hw: 'primary', ow: 1, l: 200 }, { a: 1, b: 2, hw: 'primary', ow: 1, l: 200 }] };
  const adj = buildAdjacency(map);
  const signals = { set: new Set([1]) };
  let red = T0; while (signalState(1, 0, red).state !== 'red') red += 500;
  const box = { minX: -50, minY: -50, maxX: 450, maxY: 50 };
  const st = createAmbient();
  st.cars.push({ id: 1, edge: 0, dir: 1, lane: 0, len: 4.5, s: 100, v: 12, temper: 1, alpha: 1 }); // R8 cars are lane-based
  st.seeded.set(0, 0); st.seeded.set(1, 0);
  const opts = { box, edgeIds: [0, 1], signals, now: red, cap: 1 };
  for (let i = 0; i < 200; i++) stepAmbient(st, map, adj, 0.1, opts);
  const car = st.cars.find((c) => c.id === 1);
  assert.ok(car && car.edge === 0, 'still on the approach');
  assert.ok(car.s + car.len / 2 <= 200 - AMB_STOP_M + 1e-9 && car.s > 150, `stopped at the line (s=${car.s})`); // front bumper behind the line
  assert.ok(car.stopped);
  const green = signalState(1, 0, red).nextGreenAt;
  for (let i = 0; i < 100; i++) stepAmbient(st, map, adj, 0.1, { ...opts, now: green + i * 100 });
  const after = st.cars.find((c) => c.id === 1);
  assert.ok(after && after.edge === 1, 'crossed on green');
});

function runAmbient(view, frames, dt, startNow = T0, state = createAmbient()) {
  const box = viewBox(view);
  const edgeIds = MAP.edges.map((_, i) => i).filter((i) => edgeInBox(MAP, i, box));
  const signals = buildSignals(MAP);
  const snaps = [];
  for (let f = 0; f < frames; f++) {
    stepAmbient(state, MAP, ADJ, dt, { box, view, edgeIds, signals, now: startNow + f * dt * 1000, congestionAt: (ei) => ei % 3 });
    snaps.push(new Map(state.cars.map((c) => [c.id, { ...ambientPose(MAP, c), edge: c.edge, alpha: c.alpha }])));
  }
  return { state, snaps, box, edgeIds };
}
const center = () => {
  const xs = MAP.nodes.map((n) => n.x).sort((a, b) => a - b), ys = MAP.nodes.map((n) => n.y).sort((a, b) => a - b);
  return { x: xs[xs.length >> 1], y: ys[ys.length >> 1] };
};

test('ambient positions are continuous between frames (≤ max speed × dt)', () => {
  const c = center();
  const view = { minX: c.x - 300, minY: c.y - 300, maxX: c.x + 300, maxY: c.y + 300 };
  const dt = 1 / 30;
  const { snaps } = runAmbient(view, 600, dt);
  let checked = 0;
  for (let f = 1; f < snaps.length; f++) {
    for (const [id, p] of snaps[f]) {
      const q = snaps[f - 1].get(id); if (!q) continue;
      const d = Math.hypot(p.x - q.x, p.y - q.y);
      assert.ok(d <= AMB_MAX_SPEED * dt + 1e-6, `car ${id} jumped ${d.toFixed(2)}m in one frame`);
      checked++;
    }
  }
  assert.ok(checked > 10000, `checked ${checked}`);
  // a huge frame gap (tab in background) is clamped, never a teleport
  const s = runAmbient(view, 30, dt).state;
  const before = new Map(s.cars.map((k) => [k.id, ambientPose(MAP, k)]));
  const box = viewBox(view);
  stepAmbient(s, MAP, ADJ, 30, { box, view, edgeIds: MAP.edges.map((_, i) => i).filter((i) => edgeInBox(MAP, i, box)), now: T0 + 60e3 });
  for (const k of s.cars) { const b = before.get(k.id); if (b) assert.ok(Math.hypot(ambientPose(MAP, k).x - b.x, ambientPose(MAP, k).y - b.y) <= AMB_MAX_SPEED * 0.25 + 1e-6); }
});

test('viewport culling: only cars in view+margin, deterministic, no pop-in while panning', () => {
  const c = center();
  const view = { minX: c.x - 250, minY: c.y - 250, maxX: c.x + 250, maxY: c.y + 250 };
  const a = runAmbient(view, 60, 1 / 30), b = runAmbient(view, 60, 1 / 30);
  assert.deepEqual([...a.snaps.at(-1)], [...b.snaps.at(-1)], 'same inputs → same cars');
  for (const k of a.state.cars) assert.ok(edgeInBox(MAP, k.edge, a.box), 'every simulated car is on an in-box edge');
  assert.ok(a.box.minX === view.minX - VIEW_MARGIN_M);
  const total = MAP.edges.length;
  assert.ok(a.edgeIds.length < total / 5, `simulating ${a.edgeIds.length}/${total} edges`);
  assert.ok(a.state.cars.length > 0 && a.state.cars.length <= 220);
  // pan 60 m right: cars on still-visible edges keep their identity; newcomers in view fade in
  const ids0 = new Set(a.state.cars.map((k) => k.id));
  const panned = { minX: view.minX + 60, minY: view.minY, maxX: view.maxX + 60, maxY: view.maxY };
  const p = runAmbient(panned, 1, 1 / 30, T0 + 2000, a.state);
  const kept = p.state.cars.filter((k) => ids0.has(k.id)).length;
  assert.ok(kept > ids0.size * 0.6, `kept ${kept}/${ids0.size}`);
  let newcomers = 0;
  for (const [id, s] of p.snaps[0]) {
    if (ids0.has(id)) continue;
    newcomers++;
    const inView = s.x >= panned.minX && s.x <= panned.maxX && s.y >= panned.minY && s.y <= panned.maxY;
    if (inView) assert.ok(s.alpha < 1, `new car ${id} fades in instead of popping`);
  }
  assert.ok(newcomers > 0, 'panning seeded new edges');
  // density scales with congestion
  const dens = (lvl) => { const st = createAmbient(); const box = viewBox(view); const edgeIds = a.edgeIds; stepAmbient(st, MAP, ADJ, 0.01, { box, view, edgeIds, now: T0, congestionAt: () => lvl, cap: 100000 }); return st.cars.length; };
  assert.ok(dens(2) > dens(1) && dens(1) > dens(0), `${dens(0)} < ${dens(1)} < ${dens(2)}`);
});

test('offline catch-up: a car leaving the shop mid-catch-up goes back to work (was idle until reload)', () => {
  const S = migrateSave(null, T0);
  const d = { id: 'bot', personId: AI_DRIVER_ID, q: 0.8, risk: 0.1 };
  initDriverLife(d, T0); S.drivers = [d];
  S.cars = [{ id: 1, m: 0, stage: 0, status: 'servicing', serviceUntil: T0 + 10 * 60e3, serviceReason: 'wear', drv: 'bot', x: 0, y: 0 }];
  ensureRuntime(S, T0); S.runtime.at = T0; S.stash.lastAccountedAt = T0;
  let first = null;
  advanceRealWorld(S, T0 + H, { offline: true, move: (c, dt, at) => { if (first == null) first = at; } });
  assert.equal(S.cars[0].status, 'ok');
  assert.equal(first, T0 + 10 * 60e3, 'resumed exactly when the shop finished');
});

test('derived signals are realistic in number; nyClock cache matches Intl exactly', async () => {
  const sig = buildSignals(MAP);
  assert.ok(sig.set.size >= 200 && sig.set.size <= 1200, `${sig.set.size} signals`);
  assert.equal(sig.source, 'derived-major-intersections');
  const { nyClock } = await import('../../js/clock-road.mjs');
  const f = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: 'numeric', day: 'numeric', weekday: 'short', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' });
  const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const times = [Date.UTC(2026, 2, 8, 6, 59, 59), Date.UTC(2026, 2, 8, 7, 0, 1), Date.UTC(2026, 10, 1, 5, 59, 59), Date.UTC(2026, 10, 1, 6, 0, 1)];
  for (let t = Date.UTC(2026, 0, 1); t < Date.UTC(2027, 0, 1); t += 7777777) times.push(t);
  for (const t of times) {
    const p = Object.fromEntries(f.formatToParts(t).map((x) => [x.type, x.value]));
    assert.deepEqual(nyClock(t), { year: +p.year, month: +p.month, day: +p.day, hour: +p.hour, minute: +p.minute, second: +p.second, weekday: WD.indexOf(p.weekday) });
  }
});
