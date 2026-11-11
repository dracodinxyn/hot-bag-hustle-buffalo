import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  resetFlavor, applyInsideJokes, normalizeInsideJokes, flavorTables, flavorSlots,
  flavorLines, flavorEvents, isTableSmashReward, neighborhoodPositions, sanitizeGameText,
} from '../js/buffalo-flavor.mjs';
import { loadBuffaloMap } from './upstream-0.7.3/load-map.mjs';
import { polishMap } from '../js/map-load.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const RAW = JSON.parse(readFileSync(join(root, '../js/buffalo-inside-jokes.json'), 'utf8'));

test('inside-jokes JSON is 100 jokes / 196 game lines and flattens into every slot', () => {
  assert.equal(RAW.length, 100);
  const lineCount = RAW.reduce((n, j) => n + (j.lines || []).length, 0);
  assert.equal(lineCount, 196);
  const flat = normalizeInsideJokes(RAW);
  for (const slot of flavorSlots()) {
    assert.ok(flat[slot].length > 0, `missing ingested ${slot}`);
  }
  assert.equal(flat.phoneText.length, 55);
  assert.equal(flat.pedestrianShout.length, 27);
  assert.equal(flat.driverInterviewQuote.length, 36);
  assert.equal(flat.randomEvent.length, 27);
  assert.equal(flat.loadingTip.length, 24);
  assert.equal(flat.neighborhoodLabel.length, 15);
  assert.equal(flat.roadstarReaction.length, 12);
});

test('Cheerios may stay; table smashing is never a reward; game lines stay trademark-safe', () => {
  resetFlavor();
  applyInsideJokes(RAW);
  const blob = flavorSlots().flatMap((s) => flavorLines(s)).join('\n');
  assert.match(blob, /Cheerios/);
  assert.doesNotMatch(blob, /Tim Hortons/i);
  assert.doesNotMatch(blob, /Wegmans/i);
  assert.doesNotMatch(blob, /Buffalo wings/i);
  assert.equal(sanitizeGameText('Never say "Buffalo wings" here.'), 'Never say "the other name" here.');
  // The shout may mention a table; it must not become a paid event.
  assert.ok(flavorLines('pedestrianShout').some((t) => /table/i.test(t)));
  for (const ev of flavorEvents()) {
    const smash = isTableSmashReward({ id: ev.id, joke: ev.text }, { slot: 'randomEvent', ...ev });
    assert.equal(smash, false);
    if (/smash|get the table|folding table/i.test(ev.text + ev.title + ev.id)) {
      assert.equal(ev.payMul, 1);
      assert.equal(ev.cashMin, 0);
      assert.equal(ev.xp, 0);
    }
  }
  resetFlavor();
});

test('neighborhood labels from the jokes table get map pins', () => {
  resetFlavor();
  applyInsideJokes(RAW);
  const labs = flavorTables().neighborhoodLabel.filter((n) => n.lat != null && n.lon != null);
  assert.ok(labs.length >= 10, `only ${labs.length} pinned labels`);
  assert.ok(labs.some((p) => /Canalside/i.test(p.text)));
  assert.ok(labs.some((p) => /Elevator Alley/i.test(p.text)));
  resetFlavor();
});
