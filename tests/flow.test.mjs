import test from 'node:test';
import assert from 'node:assert/strict';
import { MODELS, MERGE_STAR_PAY, tripGross, tripNet } from '../js/economy.mjs';
import { carAssetValue, upgradeCost, UPGRADES, carCostFor, garageSlots } from '../js/progression.mjs';
import { freshSave, migrateSave } from '../js/save.mjs';
import { GOALS, checkGoals } from '../js/goals.mjs';
import {
  isFreshSave, applyStarterKit, grantRookieTurbo, ROOKIE_TURBO, mergeCars, canMergeCars, mergePairs, readyMergePairs,
  mergeFee, mergePreview, autoMergeParts, partPairsCount, upgradeInfo, bestUpgrade, pickHire, quickActions, mergeWeldMs, isRookieTrip,
} from '../js/flow.mjs';
import { turboMultAt, ensureTurbo, speedScaleAt } from '../js/turbo.mjs';

const NOW = Date.UTC(2026, 10, 10, 15, 0);
let nid = 1;
const car = (m, extra = {}) => ({ id: nid++, m, stage: 0, p: { eng: 0, tir: 0, bod: 0, seat: 0 }, drv: null, st: 'idle', status: 'ok', disabled: false, wp: [], wear: 0, ...extra });
const base = () => { const S = migrateSave(freshSave(NOW), NOW); S.shop = { grade: 0 }; return S; };

test('starter kit: brand-new saves get Mom’s Hatchback once; existing saves are untouched', () => {
  const S = base();
  assert.equal(isFreshSave(S), true);
  const c = applyStarterKit(S, NOW, (m) => car(m));
  assert.equal(S.cars.length, 1); assert.equal(c.m, 0); assert.equal(c.basis, 0); assert.equal(c.gift, 'mom');
  assert.equal(carAssetValue(c), 0, 'gift car cannot be flipped to Sal for cash');
  assert.equal(applyStarterKit(S, NOW, (m) => car(m)), null, 'idempotent');
  assert.equal(S.cars.length, 1);
  const old = base(); old.st.del = 40; old.cars.push(car(1));
  assert.equal(isFreshSave(old), false);
  assert.equal(applyStarterKit(old, NOW, (m) => car(m)), null);
  assert.equal(old.cars.length, 1); assert.equal(old.flow.starter, false);
});

test('rookie turbo: granted once on a fresh save, ×5 driving for exactly 5 min, pay untouched', () => {
  const S = base(); applyStarterKit(S, NOW, (m) => car(m));
  const t = grantRookieTurbo(S, NOW);
  assert.ok(t); ensureTurbo(S);
  assert.equal(S.econ.turbos.length, 1, 'survives ensureTurbo (uses an existing turbo id)');
  assert.equal(turboMultAt(S, NOW + 1), ROOKIE_TURBO.mult);
  assert.equal(turboMultAt(S, NOW + ROOKIE_TURBO.ms), 1);
  assert.equal(speedScaleAt(S, NOW + 1), 10);
  assert.equal(grantRookieTurbo(S, NOW + 1000), null, 'only once');
  const old = base(); old.flow = { starter: false };
  assert.equal(grantRookieTurbo(old, NOW), null, 'existing players do not get it');
  assert.equal(isRookieTrip({ st: { del: 2 } }), true); assert.equal(isRookieTrip({ st: { del: 3 } }), false);
});

test('merge: two identical cars → next model with a ★, best parts kept, one spot + driver freed, fee charged', () => {
  const S = base(); S.cash = 10000;
  const a = car(0, { drv: 11, p: { eng: 2, tir: 0, bod: 1, seat: 0 } }), b = car(0, { drv: 12, p: { eng: 0, tir: 3, bod: 0, seat: 1 } });
  S.cars.push(a, b);
  assert.equal(mergePairs(S).length, 1);
  const r = mergeCars(S, a.id, b.id, NOW);
  assert.equal(r.ok, true);
  assert.equal(S.cars.length, 1);
  const m = S.cars[0];
  assert.equal(m.m, 1); assert.equal(m.ms, 1);
  assert.deepEqual(m.p, { eng: 2, tir: 3, bod: 1, seat: 1 });
  assert.equal(S.cash, 10000 - mergeFee(0)); assert.equal(mergeFee(0), Math.round(MODELS[1][1] * 0.1));
  assert.ok([11, 12].includes(r.freedDriverId) && r.freedDriverId !== m.drv, 'one driver freed, survivor keeps theirs');
  assert.equal(S.st.carMerges, 1);
  assert.equal(m.trip, null); assert.equal(m.st, 'idle');
});

test('merge gates: identical only, not busy, unlocked by shop grade, enough cash', () => {
  const S = base(); S.cash = 1e9;
  const x = car(0), y = car(1); S.cars.push(x, y);
  assert.equal(canMergeCars(S, x, y).ok, false);
  const st = car(0, { stage: 1 }); S.cars.push(st);
  assert.equal(canMergeCars(S, x, st).ok, false, 'different stage is not identical');
  assert.equal(canMergeCars(S, x, x).ok, false);
  const shop = car(0, { status: 'servicing' }); S.cars.push(shop);
  assert.equal(canMergeCars(S, x, shop).ok, false, 'car in the shop is busy');
  const m3a = car(3), m3b = car(3); S.cars.push(m3a, m3b);
  const g = canMergeCars(S, m3a, m3b);
  assert.equal(g.ok, false); assert.equal(g.locked, true, 'Sport Coupe needs shop Grade 1');
  S.shop.grade = 1; assert.equal(canMergeCars(S, m3a, m3b).ok, true);
  assert.equal(canMergeCars(S, m3a, m3b).weldMs, mergeWeldMs(4)); assert.ok(mergeWeldMs(4) > 0); assert.equal(mergeWeldMs(2), 0);
  const top1 = car(7), top2 = car(7); S.cars.push(top1, top2);
  assert.equal(canMergeCars(S, top1, top2).ok, false, 'top tier cannot merge');
  S.cash = 0; const p = car(0); S.cars.push(p);
  const poor = canMergeCars(S, x, p); assert.equal(poor.ok, false); assert.equal(poor.poor, true);
  S.cash = 1e9; S.quests = { quests: { q1: { id: 'q1', carId: p.id, driverId: 99, status: 'in_progress', assignedAt: NOW - 1, endsAt: NOW + 1e6 } }, carQuest: { [p.id]: 'q1' } };
  assert.equal(readyMergePairs(S).some((r) => r.a.id === p.id || r.b.id === p.id), false, 'quest-reserved car never merges');
});

test('merge economy: stars add pay, merged cars resell at most what you paid (no money printer)', () => {
  assert.equal(MERGE_STAR_PAY, 0.25);
  const plain = { m: 1, p: { seat: 0 } }, starred = { m: 1, ms: 1, p: { seat: 0 } };
  assert.equal(tripGross(starred, 1, 0) / tripGross(plain, 1, 0), 1.25);
  const pv = mergePreview(car(0), car(0));
  assert.equal(pv.payBefore, 150); assert.equal(pv.payAfter, MODELS[1][3] * 1.25);
  // Buy 8 hatchbacks, merge 7 times up to a Muscle Car, then sell: must lose money.
  const S = base(); S.cash = 1e7; let spent = 0;
  for (let i = 0; i < 8; i++) { const c = car(0); c.basis = carCostFor(S, 0); spent += c.basis; S.cars.push(c); }
  const cash0 = S.cash;
  for (let guard = 0; guard < 10; guard++) { const p = readyMergePairs(S)[0]; if (!p) break; assert.equal(mergeCars(S, p.a.id, p.b.id, NOW).ok, true); }
  assert.equal(S.cars.length, 1); assert.equal(S.cars[0].m, 3); assert.equal(S.cars[0].ms, 3);
  const fees = cash0 - S.cash;
  assert.ok(carAssetValue(S.cars[0]) < spent + fees, 'resale below total paid');
  assert.ok(carAssetValue(S.cars[0]) <= Math.floor((spent + fees) * 0.55) + 1);
  // Legacy cars without basis keep their old asset value exactly.
  assert.equal(carAssetValue({ m: 2, stage: 0, p: {}, wear: 0 }), Math.floor(MODELS[2][1] * 0.55));
  // Merge-then-refill beats not merging on pay per parking spot.
  const perSpotBefore = 150 / 2, perSpotAfter = (MODELS[1][3] * 1.25 + MODELS[0][3]) / 2;
  assert.ok(perSpotAfter > perSpotBefore);
});

test('parts: one-tap auto-merge follows the tap-tap rule (same type + level, max L5)', () => {
  const S = base();
  S.inv = Array(20).fill(null);
  S.inv[0] = { k: 'eng', t: 0 }; S.inv[3] = { k: 'eng', t: 0 }; S.inv[5] = { k: 'eng', t: 1 }; S.inv[7] = { k: 'tir', t: 0 }; S.inv[9] = { k: 'seat', t: 4 }; S.inv[10] = { k: 'seat', t: 4 };
  assert.equal(partPairsCount(S), 1);
  const r = autoMergeParts(S);
  assert.equal(r.merged, 2, 'eng L1+L1 → L2, then L2+L2 → L3');
  assert.deepEqual(S.inv.filter(Boolean).sort((a, b) => a.k.localeCompare(b.k) || a.t - b.t), [{ k: 'eng', t: 2 }, { k: 'seat', t: 4 }, { k: 'seat', t: 4 }, { k: 'tir', t: 0 }]);
  assert.equal(S.best, 2);
  assert.equal(autoMergeParts(S).merged, 0);
});

test('upgrades: front-loaded ladder (cheap first levels, late levels ≈ old), clear now→next copy and payback', () => {
  assert.equal(upgradeCost('ads', 0), 250); assert.equal(upgradeCost('load', 0), 150);
  const old = { ads: [600, 1.75], load: [400, 1.9], scav: [500, 2.0], hire: [450, 2.1] };
  for (const [k, [b, m]] of Object.entries(old)) {
    assert.ok(upgradeCost(k, 0) < b, `${k} level 1 cheaper`);
    const L = UPGRADES[k].max - 1, was = Math.floor(b * Math.pow(m, L)), now = upgradeCost(k, L);
    assert.ok(now > was * 0.5 && now < was * 2.5, `${k} top level within ×2.5 of the old price (${now} vs ${was})`);
    for (let l = 1; l < UPGRADES[k].max; l++) assert.ok(upgradeCost(k, l) > upgradeCost(k, l - 1), 'monotonic');
  }
  const S = base(); S.cash = 1000;
  const ads = upgradeInfo(S, 'ads', 20);
  assert.equal(ads.now, '+0% trip pay'); assert.equal(ads.next, '+10% trip pay');
  assert.equal(Math.round(ads.paybackMin), Math.round(250 / (20 * 0.1)));
  const load = upgradeInfo(S, 'load', 20); assert.match(load.next, /17\.6s pickup wait/);
  assert.equal(upgradeInfo(S, 'hire', 20).paybackMin, null);
  assert.ok(['ads', 'load'].includes(bestUpgrade(S, 20).key));
});

test('quick actions: hire first when a car is idle, then merge, buy, upgrade; max 3', () => {
  const S = base(); S.cash = 5000;
  S.apps = [{ id: 501, name: 'Dommy Ray', fee: 400, schedule: null }, { id: 502, name: 'Cheap Carl', fee: 150, schedule: null }];
  S.cars.push(car(0), car(0));
  const qa = quickActions(S, { now: NOW, ratePerMin: 10 });
  assert.equal(qa.length, 3);
  assert.equal(qa[0].kind, 'hire'); assert.match(qa[0].label, /Cheap/);
  assert.equal(qa[1].kind, 'merge');
  assert.equal(pickHire(S, NOW).id, 502, 'cheapest on-shift applicant');
  S.cash = 100; assert.equal(pickHire(S, NOW), null);
});

test('goal ladder: new “Merge two cars” goal pays once; legacy goal ids unchanged', () => {
  const ids = GOALS.map((g) => g.id);
  for (const legacy of ['hire', 't3', 'fleet3', 'st2', 'half', 'sport']) assert.ok(ids.includes(legacy));
  assert.equal(new Set(ids).size, ids.length);
  const S = base(); S.st.carMerges = 1;
  const done = checkGoals(S, {}); assert.ok(done.some((d) => d.goal.id === 'merge1'));
  assert.equal(checkGoals(S, {}).some((d) => d.goal.id === 'merge1'), false);
});
