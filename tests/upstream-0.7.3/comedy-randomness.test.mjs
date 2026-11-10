import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { CHARACTERS, POOL_SIZE, assertPoolIntegrity } from '../../js/characters.mjs';
import { FINALE, STORY_PLAN } from '../../js/story-content.mjs';
import { MISSIONS, missionById } from '../../js/ride-missions.mjs';
import {
  COMPLAINTS, COMPLIMENTS, GPS_QUIPS, DASHCAM_ANTICS, DEREHW_GAG,
  complaintText, complimentText, gpsVoiceLine, assertComedySafety, COMEDY_POOL_SIZES,
} from '../../js/comedy.mjs';
import { addComplaint, addCompliment, personName } from '../../js/real-runtime.mjs';
import { DRIVER_CALLINS, REPORT_POOL_SIZE, maybeDriverReport, ensureReports, formatDriverReport, isOceanLostRoll, OCEAN_LOST_TEXT, OCEAN_LOST_KIND } from '../../js/reports.mjs';
import {
  canUnlockShopGrade, unlockShopGrade, buyPassive, canBuyPassive,
  maintenanceSpeedMul, durabilityMul, wearPerTrip, serviceDurationMs,
  incidentChanceFactor, maintCostFactor, ensureShop, SHOP_GRADES, countCarsAtDisplayStage,
} from '../../js/mechanic-shop.mjs';

const ROOT = new URL('../../..', import.meta.url);
const storyPath = new URL('../../../js/story-content.mjs', import.meta.url);
const FROZEN_STORY_SHA256 = 'd1f448d3ad9bfa70c8de4e86f4bb011994f3a14b123a9eac520493e839990e45';

test('mission-30 finale text is unchanged (byte hash + verbatim lines)', () => {
  const buf = readFileSync(storyPath);
  const hash = createHash('sha256').update(buf).digest('hex');
  assert.equal(hash, FROZEN_STORY_SHA256);
  assert.equal(FINALE.mission, 30);
  assert.equal(FINALE.radio, 'Target is secured.. the future of our nation depends on this HVA’s ride from you. God speed and don’t fuck it up!');
  assert.equal(FINALE.firstLine, 'Uh dude, let me drive I know where to go.');
  assert.equal(FINALE.noLine, 'Do you have any idea what you are doing right now?? I HAVE AN APPOINTMENT TO FIT INSIDE THE PotUS MOUTH!!! Why the hell they even let you do the job is borderline insanity!!!');
  assert.equal(FINALE.gps, 'Please take a U turn when possible');
  const m30 = missionById(30);
  assert.equal(m30.questions.find((q) => q.id === 'potato-drive').prompt, 'Uh dude, let me drive I know where to go.');
  assert.deepEqual(m30.questions.find((q) => q.id === 'potato-drive').choices.map((c) => c.id), ['yes', 'no']);
  assert.match(STORY_PLAN.derehw, /WHERE’D D’EREHW GO\?\!/);
});

test('character pool is still 300, unique, and has procedural quirks/clues', () => {
  assert.equal(CHARACTERS.length, POOL_SIZE);
  assert.equal(POOL_SIZE, 300);
  const r = assertPoolIntegrity();
  assert.equal(r.ids, 300);
  assert.equal(r.names, 300);
  assert.equal(r.portraits, 300);
  assert.ok(CHARACTERS.every((c) => c.personality.quirk && c.personality.clue && c.personality.habit && c.personality.dashcamQuip));
  const names = new Set(CHARACTERS.map((c) => c.name.display));
  assert.equal(names.size, 300);
  const bugish = (c) => c.look.eyes === 'bug' || c.look.glasses === 'bugeye' || c.look.glasses === 'sun';
  const plain = (c) => c.look.eyes === 'normal' && (c.look.glasses === 'none' || c.look.glasses === 'round');
  assert.ok(CHARACTERS.filter((c) => bugish(c) && !c.gameplay.substanceUseProne).length >= 20);
  assert.ok(CHARACTERS.filter((c) => plain(c) && c.defaultVisualState.subtleDust).length >= 10);
  assert.ok(CHARACTERS.filter((c) => c.gameplay.substanceUseProne && (c.defaultVisualState.impairmentCue > 0.4 || c.defaultVisualState.tired > 0.55 || bugish(c))).length >= 15);
});

test('comedy pools are wired, large, and avoid the rejected GPS joke', () => {
  assertComedySafety();
  assert.ok(COMEDY_POOL_SIZES.late >= 12);
  assert.ok(COMEDY_POOL_SIZES.reckless >= 12);
  assert.ok(COMEDY_POOL_SIZES.compliments >= 12);
  assert.ok(COMEDY_POOL_SIZES.antics >= 20);
  assert.ok(COMEDY_POOL_SIZES.gps >= 20);
  const blob = GPS_QUIPS.join('\n').toLowerCase();
  assert.equal(/location is a (philosophical )?question/.test(blob), false);
  assert.equal(GPS_QUIPS.includes(DEREHW_GAG), false);
  assert.equal(DEREHW_GAG, 'WHERE’D D’EREHW GO?!');
  assert.equal(gpsVoiceLine({ now: 1, derehw: true }), DEREHW_GAG);
});

test('complaints and compliments are randomized but stable for the same trip', () => {
  const a = complaintText({ reason: 'late', tripId: 'rt1', customerId: 'HBH-0001', at: 10 });
  const b = complaintText({ reason: 'late', tripId: 'rt1', customerId: 'HBH-0001', at: 10 });
  const c = complaintText({ reason: 'late', tripId: 'rt2', customerId: 'HBH-0001', at: 10 });
  assert.equal(a, b);
  // different trip should usually differ; allow a rare collision but require variety across many
  const variety = new Set(Array.from({ length: 40 }, (_, i) => complaintText({ reason: 'late', tripId: 't' + i, customerId: 'HBH-0001', at: i })));
  assert.ok(variety.size >= 8, `late variety ${variety.size}`);
  const S = { complaints: [], compliments: [], cars: [] };
  const car = { drv: 1, trip: { id: 'rt9', customerId: 'HBH-0002' } };
  addComplaint(S, car, 100, 'late');
  addComplaint(S, car, 100, 'late'); // de-dup
  addCompliment(S, car, 100);
  assert.equal(S.complaints.length, 1);
  assert.ok(COMPLAINTS.late.includes(S.complaints[0].text));
  assert.ok(COMPLIMENTS.includes(S.compliments[0].text));
});

test('driver call-in reports are plentiful, addressed to Boss, and attributed by name', () => {
  assert.ok(REPORT_POOL_SIZE >= 120, `call-in pool ${REPORT_POOL_SIZE}`);
  assert.ok(DRIVER_CALLINS.every((line) => line.startsWith('Boss, ')));
  assert.ok(DRIVER_CALLINS.includes('Boss, I just drove into the subway.'));
  assert.equal(DRIVER_CALLINS.some((l) => /location is a (philosophical )?question/i.test(l)), false);
  const S = { drivers: [{ id: 7, name: 'Ziggy Pickleford', personId: 'HBH-0001' }], reports: null };
  const now = 200000;
  ensureReports(S, 0);
  S.reports.nextAt = now;
  const rec = maybeDriverReport(S, now);
  assert.ok(rec);
  assert.equal(rec.kind, 'call-in');
  assert.equal(rec.name, 'Ziggy Pickleford');
  assert.match(rec.text, /^Boss, /);
  const spoken = formatDriverReport({ name: rec.name }, rec.text).spoken;
  assert.equal(spoken, `${rec.name}: ${rec.text}`);
  assert.equal(maybeDriverReport(S, now), null, 'gap suppresses immediate reroll');
  // D’erehw sometimes uses the exact gag
  const D = { drivers: [{ id: 1, name: 'D’erehw', personId: 'HBH-0003' }] };
  ensureReports(D, 0);
  let hit = false;
  for (let i = 0; i < 40; i++) {
    D.reports.nextAt = 300000 + i * 200000;
    const r = maybeDriverReport(D, D.reports.nextAt);
    if (r?.text === `Boss, ${DEREHW_GAG}`) hit = true;
  }
  assert.ok(hit, 'D’erehw call-ins should sometimes use the exact WHERE’D D’EREHW GO?! gag');
});

test('rare ocean-lost call-in is distinct, lowercase "am lost", and not in the Boss pool', () => {
  assert.equal(OCEAN_LOST_TEXT, 'am lost');
  assert.equal(OCEAN_LOST_KIND, 'ocean-lost');
  assert.equal(DRIVER_CALLINS.includes('am lost'), false);
  assert.equal(DRIVER_CALLINS.some((l) => l.includes('am lost')), false);
  let hit = null;
  for (let seq = 1; seq <= 80; seq++) {
    const now = 900000 + seq * 130000;
    if (!isOceanLostRoll(now, seq)) continue;
    const S = { drivers: [
      { id: 2, name: 'Marnie Noodleman', personId: 'HBH-0004' },
      { id: 3, name: 'Otto Crumbly', personId: 'HBH-0005' },
    ] };
    ensureReports(S, 0);
    S.reports.nextAt = now;
    S.reports.seq = seq - 1;
    const rec = maybeDriverReport(S, now);
    hit = rec;
    break;
  }
  assert.ok(hit, 'should be able to roll the rare ocean-lost event');
  assert.equal(hit.kind, OCEAN_LOST_KIND);
  assert.equal(hit.text, 'am lost');
  assert.equal(hit.text.startsWith('Boss'), false);
  const lost = [hit.name];
  const Scheck = { drivers: [
    { id: 2, name: 'Marnie Noodleman', personId: 'HBH-0004', lostAtSea: hit.name === 'Marnie Noodleman' },
  ] };
  // The chosen hired driver is flagged lost at sea; the other is not.
  // Re-run captured record already has a name.
  assert.ok(['Marnie Noodleman', 'Otto Crumbly'].includes(hit.name));
});

function fleet(n, stage = 0) {
  return {
    cash: 0,
    cars: Array.from({ length: n }, (_, i) => ({ id: i + 1, stage, status: 'ok', m: 0, p: { bod: 0 }, wear: 0 })),
  };
}

test('shop grade 1 unlocks at 5 cars for $15,000', () => {
  const poor = fleet(5, 0); poor.cash = 14999;
  const no = canUnlockShopGrade(poor, 1);
  assert.equal(no.ok, false);
  const four = fleet(4, 0); four.cash = 50000;
  assert.equal(canUnlockShopGrade(four, 1).ok, false);
  const S = fleet(5, 0); S.cash = 15000;
  const yes = canUnlockShopGrade(S, 1);
  assert.equal(yes.ok, true);
  assert.equal(yes.cost, 15000);
  const r = unlockShopGrade(S);
  assert.equal(r.ok, true);
  assert.equal(r.grade, 1);
  assert.equal(S.cash, 0);
  assert.equal(S.shop.grade, 1);
  assert.equal(unlockShopGrade(S).ok, false, 'cannot skip or double-buy');
});

test('later shop grades gate on 8 stage-2, 25 stage-3, and 35 stage-4 cars (R8.3)', () => {
  assert.equal(SHOP_GRADES[1].needStage, 2);
  assert.equal(SHOP_GRADES[1].needCount, 8);
  assert.equal(SHOP_GRADES[2].needStage, 3);
  assert.equal(SHOP_GRADES[2].needCount, 25);
  assert.equal(SHOP_GRADES[3].needStage, 4);
  assert.equal(SHOP_GRADES[3].needCount, 35);
  const S = fleet(8, 0); // display stage 1
  S.cash = 1e9; S.shop = { v: 1, grade: 1, maintLevel: 0, duraLevel: 0 };
  assert.equal(countCarsAtDisplayStage(S, 2), 0);
  assert.equal(canUnlockShopGrade(S, 2).ok, false);
  for (const c of S.cars) c.stage = 1; // display Stage 2
  assert.equal(countCarsAtDisplayStage(S, 2), 8);
  assert.equal(canUnlockShopGrade(S, 2).ok, true);
  assert.equal(unlockShopGrade(S).grade, 2);

  const T = fleet(25, 1); // only stage 2
  T.cash = 1e9; T.shop = { v: 1, grade: 2, maintLevel: 0, duraLevel: 0 };
  assert.equal(canUnlockShopGrade(T, 3).ok, false);
  for (const c of T.cars) c.stage = 2; // display Stage 3
  assert.equal(canUnlockShopGrade(T, 3).ok, true);
  assert.equal(unlockShopGrade(T).grade, 3);

  const U = fleet(35, 2);
  U.cash = 1e9; U.shop = { v: 1, grade: 3, maintLevel: 0, duraLevel: 0 };
  assert.equal(canUnlockShopGrade(U, 4).ok, false);
  for (const c of U.cars) c.stage = 3; // display Stage 4
  assert.equal(canUnlockShopGrade(U, 4).ok, true);
  assert.equal(unlockShopGrade(U).grade, 4);
  assert.ok(SHOP_GRADES[1].cost > SHOP_GRADES[0].cost);
  assert.ok(SHOP_GRADES[2].cost > SHOP_GRADES[1].cost);
  assert.ok(SHOP_GRADES[3].cost > SHOP_GRADES[2].cost);
});

test('passive maint-speed and durability improve service time, wear, and incident/cost factors', () => {
  const base = fleet(5, 0); base.cash = 20000;
  unlockShopGrade(base);
  const beforeSpeed = maintenanceSpeedMul(base);
  const beforeDura = durabilityMul(base);
  const beforeWear = wearPerTrip(base, base.cars[0]);
  const beforeSvc = serviceDurationMs(base, base.cars[0]);
  const beforeInc = incidentChanceFactor(base);
  const beforeCost = maintCostFactor(base);
  assert.ok(beforeSpeed > 1, 'grade 1 already boosts service speed');
  assert.ok(beforeDura > 1);
  assert.equal(canBuyPassive(base, 'maint').ok, true);
  assert.equal(buyPassive(base, 'maint').ok, true);
  assert.equal(buyPassive(base, 'dura').ok, true);
  assert.ok(maintenanceSpeedMul(base) > beforeSpeed);
  assert.ok(durabilityMul(base) > beforeDura);
  assert.ok(wearPerTrip(base, base.cars[0]) < beforeWear);
  assert.ok(serviceDurationMs(base, base.cars[0]) < beforeSvc);
  assert.ok(incidentChanceFactor(base) < beforeInc);
  assert.ok(maintCostFactor(base) < beforeCost);
  const g4 = { cash: 0, cars: [], shop: { v: 1, grade: 4, maintLevel: 10, duraLevel: 10 } };
  assert.ok(maintenanceSpeedMul(g4) > maintenanceSpeedMul(base));
  assert.ok(durabilityMul(g4) > durabilityMul(base));
});

test('service worker cache version bumped and new modules listed', () => {
  const sw = readFileSync(new URL('../../sw.js', import.meta.url), 'utf8');
  // R7: cache name derives from js/version.mjs via ?v= (was the literal hbh-v4-ai-driver-art-20261110).
  assert.match(sw, /searchParams\.get\('v'\)/);
  assert.equal(sw.includes('hbh-v4-ai-driver-art-20261110'), false);
  for (const f of ['./js/comedy.mjs', './js/mechanic-shop.mjs', './js/reports.mjs', './js/dashcam-view.mjs', './js/ride-conversation.mjs', './js/ride-missions.mjs', './js/ai-driver.mjs']) {
    assert.ok(sw.includes(f), f);
  }
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
  assert.match(html, /import '\.\/js\/game\.mjs'/);
  const game = readFileSync(new URL('../../../js/game.mjs', import.meta.url), 'utf8');
  assert.match(game, /from '\.\/comedy\.mjs'/);
  assert.match(game, /from '\.\/mechanic-shop\.mjs'/);
  assert.match(game, /from '\.\/reports\.mjs'/);
  assert.match(game, /from '\.\/dashcam-view\.mjs'/);
  assert.match(game, /from '\.\/ai-driver\.mjs'/);
  assert.equal(game.includes('location is a philosophical'), false);
});
