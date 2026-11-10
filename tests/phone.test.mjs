import test from 'node:test';
import assert from 'node:assert/strict';
import { freshSave, migrateSave } from '../js/save.mjs';
import {
  ensurePhone, enqueue, current, dismiss, markRead, syncTutorial, tutorialStep, skipTutorial, shouldAutoOpen, noteAutoOpen,
  badgeCount, prune, PRIO, TUTORIAL, BUZZ_GAP_MS, AUTO_OPEN_GAP_MS, TUT_OPEN_GAP_MS, QUEUE_MAX, CONTACTS,
} from '../js/phone.mjs';

const T0 = Date.UTC(2026, 10, 10, 15);
const fresh = () => { const S = migrateSave(freshSave(T0), T0); S.cars.push({ id: 1, m: 0, stage: 0, status: 'ok', drv: null, p: {} }); ensurePhone(S, { fresh: true }); return S; };

test('queue: highest priority first, then oldest; one at a time', () => {
  const S = fresh();
  enqueue(S, { key: 'a', text: 'info', priority: PRIO.info }, T0);
  enqueue(S, { key: 'b', text: 'urgent', priority: PRIO.urgent }, T0 + 1);
  enqueue(S, { key: 'c', text: 'nudge', priority: PRIO.nudge }, T0 + 2);
  enqueue(S, { key: 'd', text: 'critical', priority: PRIO.critical }, T0 + 3);
  enqueue(S, { key: 'e', text: 'urgent later', priority: PRIO.urgent }, T0 + 4);
  assert.deepEqual(S.phone.queue.map((m) => m.key), ['d', 'b', 'e', 'c', 'a']);
  assert.equal(current(S, T0 + 5).key, 'd');
  dismiss(S, current(S, T0 + 5).id, T0 + 5);
  assert.equal(current(S, T0 + 6).key, 'b');
});

test('anti-spam: same key never queued twice, cooldown blocks re-queue, queue is capped', () => {
  const S = fresh();
  assert.equal(enqueue(S, { key: 'merge-0:0', text: 'x', priority: PRIO.urgent, cooldownMs: 60e3 }, T0).queued, true);
  assert.equal(enqueue(S, { key: 'merge-0:0', text: 'x', priority: PRIO.urgent, cooldownMs: 60e3 }, T0 + 10).reason, 'dup');
  dismiss(S, S.phone.queue[0].id, T0 + 20);
  assert.equal(enqueue(S, { key: 'merge-0:0', text: 'x', priority: PRIO.urgent, cooldownMs: 60e3 }, T0 + 30e3).reason, 'cooldown');
  assert.equal(enqueue(S, { key: 'merge-0:0', text: 'x', priority: PRIO.urgent, cooldownMs: 60e3 }, T0 + 61e3).queued, true);
  for (let i = 0; i < 20; i++) enqueue(S, { key: 'k' + i, text: 't', priority: i % 3 }, T0 + 1e5 + i);
  assert.equal(S.phone.queue.length, QUEUE_MAX);
  assert.ok(S.phone.queue.every((m, i, q) => i === 0 || q[i - 1].priority >= m.priority), 'still sorted');
  assert.ok(S.phone.queue.filter((m) => m.priority === 0).length <= 1, 'low priority texts are the ones dropped');
});

test('buzz: only urgent texts buzz, at most once per BUZZ_GAP_MS; non-urgent stay quiet', () => {
  const S = fresh();
  assert.equal(enqueue(S, { key: 'n1', text: 'quiet', priority: PRIO.nudge }, T0).buzz, false);
  assert.equal(enqueue(S, { key: 'u1', text: 'loud', priority: PRIO.urgent }, T0).buzz, true);
  assert.equal(enqueue(S, { key: 'u2', text: 'loud again', priority: PRIO.critical }, T0 + 5e3).buzz, false, 'rate-limited');
  assert.equal(enqueue(S, { key: 'u3', text: 'later', priority: PRIO.urgent }, T0 + BUZZ_GAP_MS + 1).buzz, true);
  assert.equal(badgeCount(S) >= 3, true);
  markRead(S); assert.equal(S.phone.unread, 0);
});

test('expiry: timed texts (rush hour etc.) disappear on their own', () => {
  const S = fresh();
  enqueue(S, { key: 'rush', text: 'rush ×2 for 10 min', priority: PRIO.urgent, ttlMs: 10 * 60e3 }, T0);
  assert.equal(current(S, T0 + 60e3)?.key, 'rush');
  prune(S, T0 + 10 * 60e3);
  assert.equal(current(S, T0 + 10 * 60e3), null);
});

test('auto-open is rate-limited and only for tutorial or urgent texts; never twice for the same text', () => {
  const S = fresh();
  const q = enqueue(S, { key: 'quiet', text: 'q', priority: PRIO.nudge }, T0).msg;
  assert.equal(shouldAutoOpen(S, q, T0), false);
  const u = enqueue(S, { key: 'u', text: 'u', priority: PRIO.urgent }, T0).msg;
  assert.equal(shouldAutoOpen(S, u, T0), true); noteAutoOpen(S, u, T0);
  assert.equal(shouldAutoOpen(S, u, T0 + 1e6), false, 'same text never auto-opens twice');
  const u2 = enqueue(S, { key: 'u2', text: 'u2', priority: PRIO.urgent }, T0 + 1000).msg;
  assert.equal(shouldAutoOpen(S, u2, T0 + 1000), false, 'too soon');
  assert.equal(shouldAutoOpen(S, u2, T0 + AUTO_OPEN_GAP_MS + 1), true);
  const t = enqueue(S, { key: 't', text: 't', priority: PRIO.nudge, tut: 'hire' }, T0 + AUTO_OPEN_GAP_MS + 2).msg;
  noteAutoOpen(S, u2, T0 + AUTO_OPEN_GAP_MS + 1);
  assert.equal(shouldAutoOpen(S, t, T0 + AUTO_OPEN_GAP_MS + 1 + TUT_OPEN_GAP_MS), true, 'tutorial texts follow quickly');
});

test('tutorial: steps arrive as texts in order and leave on their own when the thing is done', () => {
  const S = fresh();
  const seen = [];
  const step = (now) => { const m = syncTutorial(S, now); if (m) seen.push(m.tut); return tutorialStep(S)?.id; };
  assert.equal(step(T0), 'hire');
  assert.equal(current(S, T0).from, 'mom');
  S.drivers.push({ id: 9 }); S.cars[0].drv = 9;
  assert.equal(step(T0 + 1), 'firstbag');
  assert.equal(S.phone.queue.filter((m) => m.tut).length, 1, 'finished step left the queue');
  S.st.del = 1; assert.equal(step(T0 + 2), 'car2');
  S.cars.push({ id: 2, m: 0, stage: 0, status: 'ok', drv: null, p: {} }); assert.equal(step(T0 + 3), 'merge');
  S.st.carMerges = 1; S.cars = [{ id: 1, m: 1, ms: 1, stage: 0, status: 'ok', drv: 9, p: {} }]; assert.equal(step(T0 + 4), 'refill');
  S.cars.push({ id: 3, m: 0, stage: 0, status: 'ok', drv: null, p: {} }); assert.equal(step(T0 + 5), 'hire2');
  S.drivers.push({ id: 10 }); S.cars[1].drv = 10; assert.equal(step(T0 + 6), 'upgrade');
  S.up.ads = 1; assert.equal(step(T0 + 7), 'parts');
  S.phone.flags.openedParts = true; assert.equal(step(T0 + 8), 'bye');
  dismiss(S, current(S, T0 + 9).id, T0 + 9, { acted: true });
  assert.equal(tutorialStep(S), null); assert.equal(S.phone.tut.finished, true);
  assert.deepEqual(seen, TUTORIAL.map((t) => t.id));
  for (const t of TUTORIAL) { assert.ok(CONTACTS[t.from], 'every sender exists'); assert.ok(t.action?.kind && t.action.label, 'one clear action button'); }
});

test('tutorial memory: dismissed steps never come back, survive a save round-trip; skip ends it', () => {
  const S = fresh();
  syncTutorial(S, T0);
  const m = current(S, T0); assert.equal(m.tut, 'hire');
  dismiss(S, m.id, T0 + 1);
  const S2 = migrateSave(JSON.parse(JSON.stringify(S)), T0 + 2); ensurePhone(S2);
  syncTutorial(S2, T0 + 3);
  assert.notEqual(tutorialStep(S2)?.id, 'hire'); assert.equal(S2.phone.tut.dismissed.hire, true);
  assert.equal(S2.phone.queue.some((q) => q.tut === 'hire'), false);
  skipTutorial(S2, T0 + 4);
  assert.equal(tutorialStep(S2), null); assert.equal(S2.phone.queue.some((q) => q.tut), false);
  syncTutorial(S2, T0 + 5); assert.equal(S2.phone.queue.length, 0);
});

test('existing players are not ambushed by the tutorial, but still get urgent texts', () => {
  const S = migrateSave(freshSave(T0), T0); S.st.del = 300; S.cars.push({ id: 1, m: 2, stage: 1, status: 'ok', drv: 3, p: {} });
  ensurePhone(S, { fresh: false });
  assert.equal(syncTutorial(S, T0), null); assert.equal(tutorialStep(S), null);
  assert.equal(enqueue(S, { key: 'impound-1', text: 'Tony has your car', priority: PRIO.critical }, T0).buzz, true);
});
