/**
 * Funny, skippable driver interviews. Every candidate gets a unique-ish skill + a quirk.
 * Running gag: they all dodge the “drug test” with an absurd excuse, and they’re all
 * clearly a little too relaxed — cartoony stoner humor only, no actual drug-use mechanics.
 */
import { hashSeed } from './comedy.mjs';
import { flavorLines } from './buffalo-flavor.mjs';

const rnd = (...k) => hashSeed(...k) / 4294967296;
const pick = (arr, ...k) => arr[hashSeed(...k) % arr.length];

export const SKILLS = Object.freeze([
  Object.freeze({ id: 'potholes', name: 'Knows Every Pothole', desc: 'Grew up dodging Delaware’s craters. +8% driving speed.', spd: 1.08 }),
  Object.freeze({ id: 'wingsauce', name: 'Wing Sauce Sommelier', desc: 'Can rank a mild-to-suicide flight blindfolded. +15% tips on food runs.', tip: 0.15 }),
  Object.freeze({ id: 'lake', name: 'Lake Effect Veteran', desc: 'Treats whiteouts like a light drizzle. No weather slowdown.', flag: 'nosnow' }),
  Object.freeze({ id: 'talks', name: 'Talks To Customers Too Long', desc: 'A 4-minute drop becomes a Ted Talk. −8% speed, +20% tips.', spd: 0.92, tip: 0.2 }),
  Object.freeze({ id: 'shortcuts', name: 'Alley Cartographer', desc: 'Knows which alleys are “technically a street.” +6% speed.', spd: 1.06 }),
  Object.freeze({ id: 'bills', name: 'Sunday Game-Day Radar', desc: 'Can smell a tailgate from three exits out. +12% tips on Bills days.', tip: 0.12, flag: 'bills' }),
  Object.freeze({ id: 'gpszen', name: 'Argues With the GPS', desc: 'Usually wins. +5% speed, occasional monologue.', spd: 1.05 }),
  Object.freeze({ id: 'snacks', name: 'Munchies Quartermaster', desc: 'Detours past every bodega, then tips themselves in chips. +10% tips.', tip: 0.1 }),
  Object.freeze({ id: 'night', name: '3 A.M. Philosopher', desc: 'Faster after midnight, somehow. +10% speed off-peak.', spd: 1.1, flag: 'night' }),
  Object.freeze({ id: 'parallel', name: 'Parallel Parks With Feelings', desc: 'Never blocks a hydrant. +4% speed, zero drama at the curb.', spd: 1.04 }),
]);

export const QUIRKS = Object.freeze([
  'Asked if the map is “supposed to be that colorful, or is it just me.”',
  'Keeps a bag of barbecue chips on the dashboard “for negotiations.”',
  'Says “whoa” at every left turn like it’s a waterfall.',
  'Claims they can taste lake-effect snow and grade it like coffee.',
  'Honks in 6/8 time. Calls it jazz.',
  'Will absolutely take the scenic route past the wings place “for research.”',
  'Thinks every tunnel is “a vibe.” There is one tunnel.',
  'Refers to the rival company as “the government.”',
]);

export const EXCUSES = Object.freeze([
  "I'm allergic to cups.",
  'My cousin took it for me. He’s a cop. Or a guy who owns a hat.',
  'I already passed one in 2014 and I kept the receipt.',
  'The lab is on the other side of a construction cone. I respect cones.',
  'My lawyer (my aunt Donna) says vibes aren’t admissible.',
  'I only have weird blood. It’s a Buffalo thing.',
  'I did it yesterday at the grocery store but I left the paperwork in the deli line.',
  'I’m fasting for a thing. The thing is I forgot why.',
]);

export const BIOS = Object.freeze([
  'Knows every intramural soccer field from Lackawanna to Amherst.',
  'Used to fold boxes at a wings place. Still smells faintly of celery.',
  'Has strong opinions about which Timmies-style coffee shop is the coffee shop.',
  'Moved back in with two uncles and a snowblower named Gary.',
  'Once got lost on the Skyway and “had a moment.” Still talks about it.',
  'Collects parking tickets as if they were Pokémon.',
]);

const Q = (prompt, answers) => Object.freeze({ prompt, answers: Object.freeze(answers) });

function questions(seed, personId, excuse) {
  return [
    Q('Why do you want this job?', [
      'I like bags, I like hustle, I like not being on hold with National Grid.',
      'My GPS kept sending me here. I listened.',
      'The benefits are… you have benefits? Cool, still yes.',
    ]),
    Q('A whiteout hits Delaware mid-run. What do you do?', [
      'Slow down, follow the plow, narrate it like a nature doc.',
      'I have a sixth sense for potholes. Also a seventh for wings.',
      'Pull over, eat the emergency chips, resume as a better person.',
    ]),
    Q('Quick drug test before you start?', [
      excuse,
      excuse === EXCUSES[0] ? EXCUSES[1] : EXCUSES[0],
      'Can I take it after lunch? I have a very official lunch.',
    ]),
  ];
}

/** Build a skippable interview for an applicant. Deterministic on (seed, personId). */
export function rollInterview(seed, personId, usedSkillIds = []) {
  const s = (seed | 0) || 1;
  const pid = personId || 'anon';
  let skill = pick(SKILLS, 'sk', s, pid);
  const unused = SKILLS.filter((k) => !usedSkillIds.includes(k.id));
  if (unused.length) skill = unused[hashSeed('sk2', s, pid) % unused.length];
  const quirk = pick(QUIRKS, 'qk', s, pid);
  const excuse = pick(EXCUSES, 'ex', s, pid);
  const quotes = flavorLines('driverInterviewQuote');
  const quote = quotes.length ? quotes[hashSeed('qt', s, pid) % quotes.length] : '';
  const bio = (quote ? quote + ' ' : '') + pick(BIOS, 'bio', s, pid);
  return {
    skill, quirk, excuse, bio,
    questions: questions(s, pid, excuse),
    answers: [],
  };
}

/** Apply the rolled skill/quirk to a driver. Answers are flavor; they never block a hire. */
export function applyInterview(driver, interview, answers = []) {
  if (!driver || !interview) return driver;
  driver.skill = { id: interview.skill.id, name: interview.skill.name, desc: interview.skill.desc, spd: interview.skill.spd || 1, tip: interview.skill.tip || 0, flag: interview.skill.flag || null };
  driver.quirk = interview.quirk;
  driver.excuse = interview.excuse;
  driver.bio = interview.bio;
  driver.interviewAnswers = Array.isArray(answers) ? answers.slice(0, 3) : [];
  if (driver.skill.spd && driver.skill.spd !== 1 && !driver.skillSpdApplied) {
    driver.spd = Math.round((driver.spd || 1) * driver.skill.spd * 1000) / 1000;
    driver.skillSpdApplied = true;
  }
  return driver;
}

/** Existing saves: give every hired driver a skill if they’re missing one. Never overwrites. */
export function ensureDriverSkills(S) {
  const used = (S.drivers || []).map((d) => d.skill?.id).filter(Boolean);
  let n = 0;
  for (const d of S.drivers || []) {
    if (d.skill) continue;
    const iv = rollInterview(S.nid || 1, d.personId || d.id, used);
    applyInterview(d, iv, []);
    used.push(d.skill.id);
    n++;
  }
  return n;
}

export function skillMods(driver, opts = {}) {
  const sk = driver?.skill;
  if (!sk) return { spdMul: 1, tipMul: 0 };
  let spd = sk.spd || 1;
  let tip = sk.tip || 0;
  if (sk.flag === 'night' && opts.hour != null && opts.hour >= 6 && opts.hour < 22) spd = 1;
  if (sk.flag === 'bills' && !opts.bills) tip = sk.id === 'bills' ? 0 : tip;
  return { spdMul: spd, tipMul: tip };
}

export function interviewTitle(name) {
  return `Interview: ${name}`;
}
