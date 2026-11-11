import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resetFlavor, applyInsideJokes, flavorLines } from '../js/buffalo-flavor.mjs';
import {
  SKILLS, rollInterview, applyInterview, ensureDriverSkills, skillMods, interviewTitle,
} from '../js/interview.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const RAW = JSON.parse(readFileSync(join(root, '../js/buffalo-inside-jokes.json'), 'utf8'));

test('interviews roll a unique skill, a drug-test dodge, and flavor quotes; hire anyway still hires', () => {
  resetFlavor();
  applyInsideJokes(RAW);
  const quotes = flavorLines('driverInterviewQuote');
  assert.ok(quotes.length >= 30);

  const used = [];
  const seen = new Set();
  for (let i = 0; i < SKILLS.length; i++) {
    const iv = rollInterview(100 + i, 'person-' + i, used);
    assert.ok(iv.skill?.id, 'missing skill');
    assert.ok(!seen.has(iv.skill.id), `duplicate skill ${iv.skill.id}`);
    seen.add(iv.skill.id);
    used.push(iv.skill.id);
    assert.ok(iv.quirk);
    assert.ok(iv.excuse);
    assert.equal(iv.questions.length, 3);
    const drug = iv.questions[2];
    assert.match(drug.prompt, /drug test/i);
    assert.ok(drug.answers.includes(iv.excuse), 'excuse must be a drug-test answer');
    assert.ok(quotes.some((q) => iv.bio.includes(q)), 'bio should open with a driverInterviewQuote');
    const blob = [iv.bio, iv.quirk, iv.excuse, ...iv.questions.flatMap((q) => q.answers)].join('\n');
    assert.doesNotMatch(blob, /Tim Hortons/i);
    assert.doesNotMatch(blob, /Wegmans/i);
  }
  // Hire anyway: answers may be empty; skill still applies.
  const d = { id: 1, name: 'Casey', spd: 1, personId: 'casey' };
  applyInterview(d, rollInterview(7, 'casey', []), []);
  assert.ok(d.skill);
  assert.equal(d.interviewAnswers.length, 0);
  assert.match(interviewTitle('Casey'), /Casey/);
  const mods = skillMods(d, {});
  assert.ok(mods.spdMul > 0);
  resetFlavor();
});

test('ensureDriverSkills migrates existing drivers once and never overwrites', () => {
  const S = {
    nid: 3,
    drivers: [
      { id: 1, name: 'Pat', personId: 'pat', spd: 1 },
      { id: 2, name: 'Sam', personId: 'sam', spd: 1, skill: { id: 'potholes', name: 'Knows Every Pothole', spd: 1.08, tip: 0 } },
    ],
  };
  const n = ensureDriverSkills(S);
  assert.equal(n, 1);
  assert.ok(S.drivers[0].skill);
  assert.equal(S.drivers[1].skill.id, 'potholes');
  assert.notEqual(S.drivers[0].skill.id, 'potholes');
  assert.equal(ensureDriverSkills(S), 0);
});
