import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { MODELS } from '../../js/economy.mjs';
import {
  carPrice, slotCost, stageCertCost, upgradeCost, UPGRADES, crateCost, hireFeeCurve, SHOP_GRADE_COSTS,
  estCarNetPerMin, simulateCurve, curveMilestones, MODEL_UNLOCK_GRADE, MODEL_DELIVERY_MS, START_SLOTS, MAX_SLOTS,
} from '../../js/progression.mjs';
import { SHOP_GRADES } from '../../js/mechanic-shop.mjs';
import { GOALS, checkGoals, ensureEcon, activateBoost, activeBoostMul } from '../../js/goals.mjs';
import {
  eventsForMonth, pickEvent, monthKey, EVENT_CALENDAR, EVENT_OVERRIDES, tickEvents, ensureEvents, allEventIds,
  EVENT_FINE_CAP, EVENT_CASH_CAP, eventCash, findEvent,
} from '../../js/random-events.mjs';
import {
  nyLocalToUtc, dayKey, weekKey, seasonFor, xpForTier, tierForXp, cumulativeXp, TIER_COUNT, ensurePass,
  currentTasks, trackPass, claimTask, checkIn, claimTier, passSummary, SEASONS,
} from '../../js/bagel-pass.mjs';
import { leaderboardStats, LEADERBOARD_FIELDS, computeStats, recordIncome, liveRatePerMin } from '../../js/stats.mjs';
import { freshSave, migrateSave, TOKEN_WELCOME_GIFT, LEGACY_SLOT_GRANT } from '../../js/save.mjs';
import {
  PACKS, packOdds, rollPack, openPack, earnTokens, spendTokens, ensureTokens, creditVerifiedPurchase, buyTurboWithTokens,
} from '../../js/hot-tokens.mjs';
import { TOKEN_PURCHASES_ENABLED, TOKEN_BUNDLES, requestServerVerifiedPurchase } from '../../js/token-store-config.mjs';
import { BUILD_VERSION, BUILD_LABEL, CACHE_NAME } from '../../js/version.mjs';
import { PATCH_NOTES, PATCH_NOTES_HTML } from '../../js/patch-notes.mjs';

const NOV = nyLocalToUtc(2026, 11, 15, 12);
const ROOT = new URL('../../..', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');

test('story-content.mjs is byte-identical', () => {
  const h = createHash('sha256').update(readFileSync(new URL('js/story-content.mjs', ROOT))).digest('hex');
  assert.equal(h, 'd1f448d3ad9bfa70c8de4e86f4bb011994f3a14b123a9eac520493e839990e45');
});

test('curve: car models get pricier and slower to pay back (steep late game)', () => {
  let prevPrice = 0, prevPayback = 0;
  for (let i = 0; i < MODELS.length; i++) {
    const price = carPrice(i, 0, 0);
    const payback = price / estCarNetPerMin(i);
    assert.ok(price > prevPrice, `model ${i} price rises`);
    assert.ok(payback > prevPayback, `model ${i} payback minutes rise (${payback.toFixed(1)})`);
    prevPrice = price; prevPayback = payback;
  }
  // early cars pay back in minutes, the top car takes days of its own earnings
  assert.ok(carPrice(0) / estCarNetPerMin(0) < 60);
  assert.ok(carPrice(MODELS.length - 1) / estCarNetPerMin(MODELS.length - 1) > 60 * 24 * 3);
  // repeats and fleet size compound
  assert.ok(carPrice(2, 3, 10) > carPrice(2, 0, 0) * 1.5);
  // late models are grade-gated and have dealer waits
  assert.deepEqual(MODEL_UNLOCK_GRADE.slice(0, 4), [0, 0, 0, 0]);
  for (let i = 1; i < MODEL_UNLOCK_GRADE.length; i++) assert.ok(MODEL_UNLOCK_GRADE[i] >= MODEL_UNLOCK_GRADE[i - 1]);
  for (let i = 1; i < MODEL_DELIVERY_MS.length; i++) assert.ok(MODEL_DELIVERY_MS[i] >= MODEL_DELIVERY_MS[i - 1]);
});

test('curve: every sink is monotonic and gets steeper', () => {
  const mono = (f, from, to) => { let p = -1; for (let n = from; n <= to; n++) { const v = f(n); assert.ok(v > p, `${n}: ${v} > ${p}`); p = v; } };
  mono((n) => slotCost(n), START_SLOTS, MAX_SLOTS - 1);
  mono((n) => crateCost(n), 0, 20);
  mono((n) => hireFeeCurve(n, 0.5), 0, 40);
  for (const k of Object.keys(UPGRADES)) mono((n) => upgradeCost(k, n), 0, UPGRADES[k].max - 1);
  for (let m = 0; m < MODELS.length; m++) mono((s) => stageCertCost({ m, stage: s }), 0, 3);
  assert.ok(slotCost(40) / slotCost(39) >= 1.15);
  // shop grade costs: rising; gates unchanged
  assert.equal(SHOP_GRADE_COSTS[0], 15000);
  for (let i = 1; i < SHOP_GRADE_COSTS.length; i++) assert.ok(SHOP_GRADE_COSTS[i] > SHOP_GRADE_COSTS[i - 1] * 10);
  const g = SHOP_GRADES.filter((x) => x.grade > 0);
  assert.deepEqual(g.map((x) => x.cost), [...SHOP_GRADE_COSTS]);
  assert.equal(g[0].needCars, 5); assert.equal(g[0].needStage, 0);
  assert.deepEqual(g.slice(1).map((x) => [x.needCount, x.needStage]), [[8, 2], [25, 3], [35, 4]]); // R8.3
});

test('curve simulator: fast early ramp, slow late game', () => {
  // R8.3 targets: 5 cars + grade 1 in ~15 min, grade 2 in 2–3 h, grade 3 ~1 day, grade 4 multi-day
  const ms = curveMilestones(simulateCurve({ startCash: 6000, goals: GOALS }));
  assert.ok(ms.car1 <= 2 && ms.car5 <= 15, `5 cars in ${ms.car5} min`);
  assert.ok(ms.grade1 <= 15, `grade 1 in ${ms.grade1} min`);
  assert.ok(ms.grade2 >= 90 && ms.grade2 <= 180, `grade 2 in ${ms.grade2} min`);
  assert.ok(ms.grade3 >= 14 * 60 && ms.grade3 <= 30 * 60, `grade 3 in ${ms.grade3} min`);
  assert.ok(ms.grade4 >= 60 * 24 * 3, 'final grade takes days');
});

test('goals pay rewards once and keep legacy ids', () => {
  for (const id of ['hire', 't3', 'fleet3', 'st2', 'half', 'sport']) assert.ok(GOALS.find((g) => g.id === id), id);
  assert.equal(new Set(GOALS.map((g) => g.id)).size, GOALS.length);
  for (const g of GOALS) assert.ok(g.joke && g.reward, g.id);
  const S = migrateSave(null, NOV);
  S.st.del = 1; S.st.earned = 100;
  const cash0 = S.cash;
  const first = checkGoals(S);
  assert.ok(first.length >= 1);
  assert.ok(S.cash >= cash0);
  assert.equal(checkGoals(S).length, 0, 'no double payout');
});

test('boosts: one at a time, wall-clock expiry', () => {
  const S = migrateSave(null, NOV); ensureEcon(S);
  S.econ.boostInv = { 'wing-rush': 1, 'sal-coupon': 1 };
  assert.ok(activateBoost(S, 'wing-rush', NOV).ok);
  assert.equal(activateBoost(S, 'sal-coupon', NOV + 1000).ok, false);
  assert.equal(activeBoostMul(S, NOV + 60e3), 1.25);
  assert.equal(activeBoostMul(S, NOV + 31 * 60e3), 1);
});

test('monthly events: rotation, determinism, overrides, caps', () => {
  const months = new Set(Object.keys(EVENT_CALENDAR).map(Number));
  for (let m = 1; m <= 12; m++) assert.ok(months.has(m) && EVENT_CALENDAR[m].length >= 3, `month ${m}`);
  const nov = eventsForMonth(NOV), mar = eventsForMonth(nyLocalToUtc(2027, 3, 10, 12));
  assert.ok(nov.monthly.some((e) => e.id.startsWith('nov-')));
  assert.ok(nov.monthly.some((e) => e.id === EVENT_OVERRIDES['2026-11'][0].id), 'Nov 2026 override present');
  assert.ok(mar.monthly.every((e) => e.id.startsWith('mar-')));
  assert.equal(monthKey(NOV), '2026-11');
  // NY month boundary: 2026-12-01 00:30 NY is December, 23:30 Nov 30 is November
  assert.equal(monthKey(nyLocalToUtc(2026, 12, 1, 0, 30)), '2026-12');
  assert.equal(monthKey(nyLocalToUtc(2026, 11, 30, 23, 30)), '2026-11');
  for (let s = 0; s < 30; s++) {
    const a = pickEvent(NOV, s), b = pickEvent(NOV, s);
    assert.equal(a.id, b.id);
    const ids = [...nov.monthly, ...nov.evergreen].map((e) => e.id);
    assert.ok(ids.includes(a.id));
  }
  // monthly events are weighted above evergreen
  let monthly = 0; for (let s = 0; s < 400; s++) if (nov.monthly.some((e) => e.id === pickEvent(NOV, s).id)) monthly++;
  assert.ok(monthly > 200, `monthly picks ${monthly}/400`);
  assert.equal(new Set(allEventIds()).size, allEventIds().length);
  for (const id of allEventIds()) {
    const e = findEvent(id); const c = eventCash(e, 1e7);
    assert.ok(c <= EVENT_CASH_CAP && c >= -EVENT_FINE_CAP, id);
  }
  // tick: a fine never pushes cash below 0
  const S = migrateSave(null, NOV); ensureEvents(S, NOV); S.cash = 3;
  for (let i = 0; i < 40; i++) { tickEvents(S, NOV + i * 3600e3, { ratePerMin: 500 }); assert.ok(S.cash >= 0); }
  assert.ok(S.events.history.length > 0);
});

test('bagel pass: seasons, daily/weekly tasks, XP, tiers', () => {
  assert.equal(seasonFor(NOV).id, SEASONS[0].id);
  assert.match(seasonFor(nyLocalToUtc(2031, 6, 1)).name, /Bonus Season/);
  assert.equal(dayKey(nyLocalToUtc(2026, 11, 15, 23, 59)), dayKey(nyLocalToUtc(2026, 11, 15, 0, 1)));
  assert.equal(weekKey(nyLocalToUtc(2026, 11, 16, 1)), weekKey(nyLocalToUtc(2026, 11, 22, 23)));
  assert.notEqual(weekKey(nyLocalToUtc(2026, 11, 15, 23)), weekKey(nyLocalToUtc(2026, 11, 16, 1)));
  for (let i = 1; i < TIER_COUNT; i++) assert.ok(xpForTier(i) > xpForTier(i - 1));
  assert.equal(tierForXp(cumulativeXp(5)), 5);
  assert.equal(tierForXp(cumulativeXp(5) - 1), 4);
  assert.equal(tierForXp(1e9), TIER_COUNT);

  const S = migrateSave(null, NOV);
  const t1 = currentTasks(S, NOV, { fleet: 3, ratePerMin: 50 });
  assert.equal(t1.daily.length, 3); assert.equal(t1.weekly.length, 2);
  assert.deepEqual(currentTasks(S, NOV + 3600e3).daily.map((t) => t.id), t1.daily.map((t) => t.id), 'same board all day');
  const task = t1.daily[0];
  assert.equal(claimTask(S, task.id, NOV).ok, false, 'not done yet');
  trackPass(S, task.counter, task.target, NOV);
  const r = claimTask(S, task.id, NOV);
  assert.ok(r.ok); assert.equal(S.pass.xp, task.xp);
  assert.equal(claimTask(S, task.id, NOV).ok, false, 'no double claim');
  // next day: new board, counters reset
  const tomorrow = NOV + 86400e3;
  const t2 = currentTasks(S, tomorrow);
  assert.ok(t2.daily.every((t) => !t.done && t.have === 0));
  // check-in streak
  const c1 = checkIn(S, NOV); assert.ok(c1.ok); assert.equal(c1.streak, 1);
  assert.equal(checkIn(S, NOV + 60e3).ok, false);
  const c2 = checkIn(S, tomorrow); assert.equal(c2.streak, 2); assert.ok(c2.xp > c1.xp);
  // tiers claim once
  S.pass.xp = cumulativeXp(7);
  assert.deepEqual(passSummary(S, tomorrow).claimable, [1, 2, 3, 4, 5, 6, 7]);
  const c7 = claimTier(S, 7, tomorrow);
  assert.ok(c7.ok); assert.ok(c7.reward.turbo, 'tier 7 grants a turbo');
  assert.equal(claimTier(S, 7, tomorrow).ok, false);
  assert.equal(claimTier(S, 8, tomorrow).ok, false);
  // season reset archives progress and reports unclaimed tiers
  let reset = null;
  ensurePass(S, nyLocalToUtc(2027, 2, 2, 12), { onReset: (x) => { reset = x; } });
  assert.ok(reset); assert.equal(reset.tier, 7); assert.ok(reset.unclaimed.includes(1));
  assert.equal(S.pass.xp, 0); assert.equal(S.pass.archive[0].tier, 7);
});

test('stats: leaderboard returns exactly the 7 fields with correct values', () => {
  const S = migrateSave(null, NOV);
  S.cash = 1000; S.st.earned = 5000; S.st.meters = 1609.344 * 12.5;
  S.drivers = [{ id: 'd1' }, { id: 'd2' }];
  S.cars = [{ id: 1, m: 0, stage: 0, status: 'ok', drv: 'd1' }, { id: 2, m: 1, stage: 0, status: 'totaled' }];
  S.entertain = { completed: [1, 2, 2, 5] }; S.st.questsClaimed = 3;
  recordIncome(S, NOV - 60e3, 300); recordIncome(S, NOV - 120e3, 150);
  const L = leaderboardStats(S, NOV);
  assert.deepEqual(Object.keys(L), [...LEADERBOARD_FIELDS]);
  assert.deepEqual(LEADERBOARD_FIELDS, ['total_wealth', 'total_cash_earned', 'miles_driven', 'drivers_count', 'cars_count', 'current_rate', 'missions_completed']);
  assert.equal(L.total_cash_earned, 5000);
  assert.equal(L.miles_driven, 12.5);
  assert.equal(L.drivers_count, 2);
  assert.equal(L.cars_count, 1, 'totaled cars excluded');
  assert.equal(L.missions_completed, 3 + 3);
  assert.ok(L.total_wealth > 1000, 'cash + fleet value');
  assert.equal(L.current_rate, liveRatePerMin(S, NOV));
  assert.ok(L.current_rate > 0);
  for (const v of Object.values(L)) assert.ok(Number.isFinite(v) && v >= 0);
  const empty = leaderboardStats({}, NOV);
  for (const v of Object.values(empty)) assert.equal(v, 0);
  assert.ok(computeStats(S, NOV).best_car);
});

test('save migration: legacy saves keep progress and gain R7 systems', () => {
  const legacy = freshSave(NOV - 86400e3);
  delete legacy.progV; delete legacy.econ; delete legacy.audio; delete legacy.cosmetics;
  legacy.cash = 123456; legacy.st.earned = 999999; legacy.st.del = 420;
  legacy.cars = Array.from({ length: 6 }, (_, i) => ({ id: i + 1, m: i % 3, stage: 1, status: 'ok', drv: null, trips: 10 }));
  legacy.miles = { hire: true, t3: true };
  legacy.tripHistory = [{ id: 't1', distanceM: 2000 }, { id: 't2', distanceM: 3000 }];
  const S = migrateSave(structuredClone(legacy), NOV);
  assert.equal(S.cash, 123456); assert.equal(S.st.earned, 999999); assert.equal(S.st.del, 420);
  assert.equal(S.cars.length, 6);
  assert.equal(S.econ.slots, LEGACY_SLOT_GRANT);
  assert.equal(S.st.meters, 5000);
  assert.equal(S.st.carsBought, 6);
  assert.ok(S.miles.hire && S.miles.t3);
  assert.equal(S.tokens.balance, TOKEN_WELCOME_GIFT);
  assert.ok(S.pass && S.events && S.audio);
  assert.equal(S.audio.muted, false);
  // idempotent: re-migrating doesn't re-gift or reset
  S.tokens.balance = 3; S.econ.slots = 12; S.pass.xp = 77;
  const again = migrateSave(JSON.parse(JSON.stringify(S)), NOV + 1000);
  assert.equal(again.tokens.balance, 3); assert.equal(again.econ.slots, 12); assert.equal(again.pass.xp, 77);
  // fresh / corrupt saves
  const f = migrateSave(null, NOV);
  assert.equal(f.cash, 6000); assert.equal(f.econ.slots, START_SLOTS); assert.equal(f.tokens.balance, TOKEN_WELCOME_GIFT);
  assert.ok(migrateSave('garbage', NOV).econ);
});

test('hot tokens: pack odds sum to 1, rolls deterministic, odds roughly honored', () => {
  for (const id of Object.keys(PACKS)) {
    const odds = packOdds(id);
    assert.ok(Math.abs(odds.reduce((s, o) => s + o.odds, 0) - 1) < 1e-9, id);
    for (let r = 1; r <= 50; r++) assert.equal(rollPack(id, 1234, r).entry.id, rollPack(id, 1234, r).entry.id);
    const counts = {}; const N = 40000;
    for (let r = 1; r <= N; r++) { const e = rollPack(id, 99, r).entry.id; counts[e] = (counts[e] || 0) + 1; }
    for (const o of odds) assert.ok(Math.abs((counts[o.id] || 0) / N - o.odds) < 0.012, `${id}/${o.id}`);
  }
  // cash boosts are rare prizes
  for (const id of Object.keys(PACKS)) {
    const cash = packOdds(id).filter((o) => /tip-jar|couch-cash|beef-weck|cash/i.test(o.id)).reduce((s, o) => s + o.odds, 0);
    assert.ok(cash <= 0.2, `${id} cash odds ${cash}`);
  }
  const A = migrateSave(null, NOV), B = structuredClone(A);
  const ra = openPack(A, 'greasy', 'tx-a'), rb = openPack(B, 'greasy', 'tx-a');
  assert.ok(ra.ok); assert.equal(ra.entry.id, rb.entry.id, 'same save + roll → same prize');
});

test('hot tokens: no negatives, no double-spend, purchases disabled', () => {
  const S = migrateSave(null, NOV);
  assert.equal(S.tokens.balance, 20);
  assert.equal(spendTokens(S, 5, null).ok, false, 'txId required');
  assert.equal(spendTokens(S, -5, 'neg').ok, false);
  assert.equal(spendTokens(S, NaN, 'nan').ok, false);
  assert.equal(spendTokens(S, 21, 'big').ok, false);
  assert.equal(S.tokens.balance, 20);
  assert.ok(spendTokens(S, 10, 'tx1').ok);
  const dup = spendTokens(S, 10, 'tx1');
  assert.equal(dup.ok, false); assert.ok(dup.duplicate);
  assert.equal(S.tokens.balance, 10);
  assert.equal(openPack(S, 'tailgate', 'p1').ok, false, 'cannot afford 30');
  assert.equal(S.tokens.balance, 10);
  assert.ok(earnTokens(S, 5, 'goal-x').ok);
  assert.equal(earnTokens(S, 5, 'goal-x').ok, false, 'earn idempotent');
  assert.equal(S.tokens.balance, 15);
  assert.ok(buyTurboWithTokens(S, 'x5-1h', 'tb1').ok);
  assert.equal(S.tokens.balance, 0);
  assert.equal(buyTurboWithTokens(S, 'x5-1h', 'tb2').ok, false);
  S.tokens.balance = -50; ensureTokens(S); assert.equal(S.tokens.balance, 0, 'corrupt negative clamps');
  S.tokens.balance = 7.9; ensureTokens(S); assert.equal(S.tokens.balance, 7);
  // real-money purchases: disabled, isolated, no payment code
  assert.equal(TOKEN_PURCHASES_ENABLED, false);
  assert.ok(TOKEN_BUNDLES.length >= 3);
  const rc = { id: 'r1', signature: 'x', tokens: 100 };
  assert.equal(creditVerifiedPurchase(S, rc).ok, false);
  assert.equal(creditVerifiedPurchase(S, rc, { enabled: true }).ok, false, 'no verifier → no credit');
  assert.equal(creditVerifiedPurchase(S, rc, { enabled: true, verify: () => false }).ok, false);
  assert.equal(S.tokens.balance, 7);
  return requestServerVerifiedPurchase('pouch').then((r) => {
    assert.equal(r.ok, false);
    const cfg = read('js/token-store-config.mjs') + read('js/hot-tokens.mjs');
    assert.doesNotMatch(cfg, /fetch\(|XMLHttpRequest|stripe|paypal|PaymentRequest|WebSocket/i);
  });
});

test('version module drives the build label, sw cache and patch notes', () => {
  assert.equal(BUILD_LABEL, 'Build 0.7.3 · 2026-11-10');
  const html = read('index.html'), sw = read('sw.js');
  assert.match(html, /sw\.js\?v=' \+ encodeURIComponent\(BUILD_VERSION\)/);
  assert.match(html, /id="buildLabel"/);
  assert.match(html, /id="notes"/);
  // sw derives the same name as CACHE_NAME
  const V = BUILD_VERSION;
  const C = 'hbh-v' + V.replace(/[^0-9a-z.\-]/gi, '') + '-r8';
  assert.equal(C, CACHE_NAME);
  assert.match(sw, /'hbh-v' \+ V\.replace/);
  for (const f of ['version', 'patch-notes', 'progression', 'goals', 'random-events', 'bagel-pass', 'stats', 'sfx', 'hustle-ui', 'hot-tokens', 'token-store-config', 'turbo', 'signals', 'ambient-traffic', 'car-sprites', 'roads', 'road-render', 'collisions', 'map-frame', 'map-load']) {
    assert.ok(sw.includes(`./js/${f}.mjs`), f);
  }
  assert.ok(PATCH_NOTES.current.items.length >= 6); // R8 notes are shorter; 0.6.0 moved to history
  assert.match(PATCH_NOTES_HTML, /Build 0\.7\.3/);
  for (const h of ['Buffalo', 'am lost', 'robot', 'mechanic', 'Traffic lag']) assert.ok(PATCH_NOTES_HTML.toLowerCase().includes(h.toLowerCase()), h);
  // flagged-off features are not advertised as shipped
  assert.doesNotMatch(PATCH_NOTES_HTML, /buy tokens|real money bundles|leaderboard/i);
  assert.doesNotMatch(PATCH_NOTES_HTML, /location is a question/i);
});
