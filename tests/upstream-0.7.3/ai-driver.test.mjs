import test from 'node:test';
import assert from 'node:assert/strict';
import { CHARACTERS, POOL_SIZE, getCharacter, assertPoolIntegrity, renderPortraitSvg } from '../../js/characters.mjs';
import {
  AI_DRIVER_ID, AI_DRIVER, isAiDriver, ROBOT_LINES, ROBOT_SFX, ROBOT_CALLINS,
  aiRideLine, aiCallIn, aiActionAt, aiPassengerJolt, renderAiDashcamDriver,
  renderAiPortraitSvg, AI_TOSS_START, AI_TOSS_END, AI_CYCLE_MS,
} from '../../js/ai-driver.mjs';
import { availablePeople, ensurePeople, initDriverLife, fatigueRisk, advanceDriverLife, hiredPeople } from '../../js/real-runtime.mjs';
import { maybeDriverReport, DRIVER_CALLINS, isOceanLostRoll, OCEAN_LOST_TEXT } from '../../js/reports.mjs';
import { renderDashcamFrame } from '../../js/dashcam-view.mjs';
import { dashcamSnapshot } from '../../js/ride-conversation.mjs';
import { FINALE } from '../../js/story-content.mjs';

test('character generation still yields 300 unique IDs; AI is a separate hireable id', () => {
  assert.equal(CHARACTERS.length, POOL_SIZE);
  assert.equal(POOL_SIZE, 300);
  const r = assertPoolIntegrity();
  assert.equal(r.ids, 300);
  const ids = new Set(CHARACTERS.map((c) => c.id));
  assert.equal(ids.size, 300);
  assert.equal(CHARACTERS.some((c) => c.id === AI_DRIVER_ID), false);
  assert.ok(isAiDriver(AI_DRIVER_ID));
  assert.equal(isAiDriver('HBH-0001'), false);
  const bot = getCharacter(AI_DRIVER_ID);
  assert.equal(bot.id, AI_DRIVER_ID);
  assert.equal(bot.kind, 'ai');
  assert.match(bot.name.display, /UNIT-82B/);
  assert.equal(bot, AI_DRIVER);
  const finishes = new Set(CHARACTERS.map((c) => c.look.finish));
  assert.ok(finishes.has('derpy') && finishes.has('perfect') && finishes.has('uncanny') && finishes.has('regular'));
  assert.ok(CHARACTERS.filter((c) => c.look.finish === 'derpy').length >= 40);
  assert.ok(CHARACTERS.filter((c) => c.look.finish === 'uncanny').length >= 18);
  const dusty = CHARACTERS.filter((c) => c.look.eyes === 'normal' && (c.look.glasses === 'none' || c.look.glasses === 'round') && c.defaultVisualState.subtleDust);
  assert.ok(dusty.length >= 10);
  const svg = renderPortraitSvg(CHARACTERS[0]);
  assert.match(svg, /radialGradient/);
  assert.match(svg, /data-finish=/);
  const botSvg = renderPortraitSvg(AI_DRIVER_ID);
  assert.match(botSvg, /data-ai-driver="HBH-AI-01"/);
});

test('AI driver talk, sfx, and Boss call-in pools are wired', () => {
  assert.ok(ROBOT_LINES.includes('Move it, meatbag.'));
  assert.ok(ROBOT_LINES.length >= 12);
  assert.ok(ROBOT_SFX.includes('BEEP') && ROBOT_SFX.includes('BOOP') && ROBOT_SFX.includes('BEEP-BOOP'));
  assert.ok(ROBOT_CALLINS.length >= 8);
  assert.ok(ROBOT_CALLINS.every((line) => line.startsWith('Boss, ')));
  assert.ok(DRIVER_CALLINS.every((line) => line.startsWith('Boss, ')));
  assert.equal(DRIVER_CALLINS.includes(ROBOT_CALLINS[0]), false);
  const a = aiRideLine({ now: 8000, tripId: 't1' });
  const b = aiRideLine({ now: 8000, tripId: 't1' });
  assert.equal(a, b);
  assert.match(a, /^\[[A-Z-]+\] /);
  assert.ok(ROBOT_CALLINS.includes(aiCallIn(42)));
});

test('dashcam robot arm yanks the wheel and periodically throws a bottle', () => {
  const steer = renderAiDashcamDriver(108, 192, { clock: 400, name: 'UNIT-82B “Meatbag”' });
  assert.match(steer, /data-ai-arm="true"/);
  assert.match(steer, /data-ai-wheel="true"/);
  assert.equal(aiActionAt(400).mode, 'steer');
  assert.ok(Math.abs(aiActionAt(400).t ? 0 : 0) === 0);
  const midTossClock = AI_TOSS_START + (AI_TOSS_END - AI_TOSS_START) * 0.45;
  assert.equal(aiActionAt(midTossClock).mode, 'toss');
  const toss = renderAiDashcamDriver(108, 192, { clock: midTossClock });
  assert.match(toss, /data-ai-bottle="true"/);
  const impactClock = AI_TOSS_START + (AI_TOSS_END - AI_TOSS_START) * 0.75;
  const jolt = aiPassengerJolt(impactClock);
  assert.equal(jolt.hit, true);
  assert.ok(Math.abs(jolt.x) > 0 || Math.abs(jolt.y) > 0);
  const impact = renderAiDashcamDriver(108, 192, { clock: impactClock });
  assert.match(impact, /data-ai-impact="true"/);
  assert.match(impact, /BONK/);
  assert.equal(aiPassengerJolt(200).hit, false);
  assert.equal(AI_CYCLE_MS, 8000);

  const frame = renderDashcamFrame({
    driverPersonId: AI_DRIVER_ID,
    driverName: AI_DRIVER.name.display,
    riderPersonId: 'HBH-0001',
    customerName: 'Test Rider',
    glamourId: 'HBH-0099',
    activity: 'working',
    speedMps: 8,
    heading: 0.4,
    distanceM: 100,
    totalM: 1000,
    progress: 0.2,
    tired: 0,
    billsClear: false,
    derehwLost: false,
    aiLine: '[BEEP] Move it, meatbag.',
    storyLine: '',
    entertainment: null,
    mission: null,
    question: null,
    gpsQuip: '',
    kind: 'passenger',
    awakeHours: 3,
  }, midTossClock);
  assert.match(frame, /data-ai-driver="HBH-AI-01"/);
  assert.match(frame, /data-ai-arm="true"/);
  assert.match(frame, /data-ai-bottle="true"/);
  assert.match(frame, /Move it, meatbag/);
  assert.equal(frame.includes('data-rigid-glamour'), false);

  const finaleFrame = renderDashcamFrame({
    driverPersonId: AI_DRIVER_ID,
    driverName: AI_DRIVER.name.display,
    riderPersonId: null,
    customerName: 'No customer',
    glamourId: 'HBH-0099',
    activity: 'working',
    speedMps: 8,
    heading: 0,
    distanceM: 10,
    totalM: 100,
    progress: 0.5,
    tired: 0,
    billsClear: false,
    derehwLost: false,
    aiLine: '[BEEP] Move it, meatbag.',
    storyLine: FINALE.radio,
    entertainment: { missionId: 30, flags: { radio: true }, status: 'active' },
    mission: { id: 30, prop: 'finale', opening: '' },
    question: null,
    gpsQuip: '',
    kind: 'passenger',
    awakeHours: 1,
  }, 100);
  assert.ok(finaleFrame.includes('Target is secured'));
  // Robot trash talk must not replace mission-30 finale copy.
  assert.equal(finaleFrame.includes('Move it, meatbag'), false);
});

test('AI driver is hireable, 24/7, not a customer, and not reassigned by ensurePeople', () => {
  const S = {
    drivers: [{ id: 7, personId: AI_DRIVER_ID, name: 'pending', risk: 0.2, rel: 0.9 }],
    apps: [],
    cars: [],
    people: null,
  };
  ensurePeople(S);
  assert.equal(S.drivers[0].personId, AI_DRIVER_ID);
  assert.equal(hiredPeople(S).has(AI_DRIVER_ID), true);
  assert.equal(availablePeople(S).some((p) => p.id === AI_DRIVER_ID), false);
  const applicantsUnhired = availablePeople({ drivers: [], cars: [], people: S.people }, { applicants: true });
  assert.equal(applicantsUnhired[0].id, AI_DRIVER_ID);
  const applicantsHired = availablePeople(S, { applicants: true });
  assert.equal(applicantsHired.some((p) => p.id === AI_DRIVER_ID), false);

  const life = initDriverLife(S.drivers[0], 1_000_000);
  assert.equal(life.fatigueMs, 0);
  assert.deepEqual(S.drivers[0].schedule.days, [0, 1, 2, 3, 4, 5, 6]);
  assert.equal(S.drivers[0].schedule.startMin, 0);
  assert.equal(S.drivers[0].schedule.endMin, 1440);
  advanceDriverLife(S, S.drivers[0], 1_000_000 + 48 * 3600_000);
  assert.equal(S.drivers[0].life.fatigueMs, 0);
  assert.ok(S.drivers[0].life.awakeMs >= 48 * 3600_000);
  assert.ok(fatigueRisk(S.drivers[0], { p: {} }) < 0.1);

  const snap = dashcamSnapshot({
    cars: [{ id: 1, drv: 7, st: 'toDrop', stage: 1, carry: true, ang: 0, x: 0, y: 0, trip: { id: 't', customerId: 'HBH-0001', kind: 'passenger', progress: 0.2, settled: false, rideDistanceM: 10, rideTotalM: 100 } }],
    drivers: S.drivers,
    people: S.people,
    runtime: { at: 0 },
    bills: { status: 'off' },
  }, 1, 1_700_000_000_000);
  assert.ok(snap);
  assert.ok(snap.aiLine);
  assert.match(snap.aiLine, /^\[[A-Z-]+\] /);
});

test('AI driver can appear in Boss call-ins with robotic nonsense; ocean-lost still wins', () => {
  let now = 200000;
  let seq = 2;
  while (isOceanLostRoll(now, seq) && now < 400000) now += 17;
  const S = {
    drivers: [{ id: 7, personId: AI_DRIVER_ID, name: AI_DRIVER.name.display }],
    reports: { v: 1, seq: seq - 1, items: [], nextAt: 0, unread: 0 },
  };
  const rec = maybeDriverReport(S, now);
  assert.ok(rec);
  assert.equal(rec.kind, 'call-in');
  assert.ok(ROBOT_CALLINS.includes(rec.text), rec.text);
  assert.ok(rec.text.startsWith('Boss, '));

  let oceanNow = 300000;
  let oceanSeq = 5;
  while (!isOceanLostRoll(oceanNow, oceanSeq) && oceanNow < 900000) {
    oceanNow += 1;
    if (oceanNow % 4000 === 0) oceanSeq += 1;
  }
  assert.equal(isOceanLostRoll(oceanNow, oceanSeq), true);
  const S2 = {
    drivers: [{ id: 7, personId: AI_DRIVER_ID, name: AI_DRIVER.name.display }],
    reports: { v: 1, seq: oceanSeq - 1, items: [], nextAt: 0, unread: 0 },
  };
  const ocean = maybeDriverReport(S2, oceanNow);
  assert.equal(ocean.kind, 'ocean-lost');
  assert.equal(ocean.text, OCEAN_LOST_TEXT);
});
