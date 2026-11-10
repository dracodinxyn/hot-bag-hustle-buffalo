/**
 * Bagel Pass — free seasonal reward track. NO real money, no premium lane.
 * XP comes from rotating daily tasks, a few weekly tasks, a daily clock-in streak,
 * goals and some random events. Seasons have NY-local start/end dates and reset.
 *
 * To schedule a new season, add it to SEASONS. Dates outside the list fall back to
 * auto quarterly seasons (Feb/May/Aug/Nov starts) so the pass never breaks.
 */
import { hashSeed } from './comedy.mjs';
import { nyParts } from './random-events.mjs';

export const PASS_V = 1;
export const TIER_COUNT = 30;
export const DAILY_TASK_COUNT = 3;
export const WEEKLY_TASK_COUNT = 2;
export const BONUS_XP_PER_SCHMEAR = 1000; // after tier 30, every 1000 XP = a bonus schmear

export const SEASONS = Object.freeze([
  Object.freeze({ id: 's1-everything', name: 'Season 1 · Everything Bagel', start: '2026-11-01', end: '2027-01-31', tagline: 'Contains every seed. Also one mystery seed. Do not ask about the mystery seed.' }),
  Object.freeze({ id: 's2-poppy', name: 'Season 2 · Poppy Seed Panic', start: '2027-02-01', end: '2027-04-30', tagline: 'Fails every drug test. Passes every vibe check.' }),
  Object.freeze({ id: 's3-salt', name: 'Season 3 · Salt Bagel Summer', start: '2027-05-01', end: '2027-07-31', tagline: 'Saltier than a Bills fan in January.' }),
  Object.freeze({ id: 's4-cinnamon', name: 'Season 4 · Cinnamon Raisin (Controversial)', start: '2027-08-01', end: '2027-10-31', tagline: 'Half the city loves it. The other half filed a complaint.' }),
]);
const AUTO_FLAVORS = ['Sesame Seed Hustle', 'Onion Breath Grind', 'Pumpernickel Panic', 'Asiago Anarchy', 'Jalapeño Cheddar Chaos', 'Plain (Brave Choice)', 'Blueberry Betrayal', 'Garlic Gauntlet'];

// ---------- NY-local date helpers ----------
function ymd(s) { const [y, m, d] = s.split('-').map(Number); return { y, m, d }; }
/** UTC ms for NY-local wall time y-m-d hh:mm (handles EST/EDT). */
export function nyLocalToUtc(y, m, d, hh = 0, mm = 0) {
  let guess = Date.UTC(y, m - 1, d, hh + 5, mm); // EST first guess
  for (let i = 0; i < 3; i++) {
    const p = nyParts(guess);
    const minutes = new Date(guess).getUTCMinutes();
    const want = Date.UTC(y, m - 1, d, hh, mm), got = Date.UTC(p.year, p.month - 1, p.day, p.hour, minutes);
    if (want === got) break;
    guess += want - got;
  }
  return guess;
}
export function dayKey(now) { const p = nyParts(now); return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`; }
/** Week key = NY date of that week's Monday. */
export function weekKey(now) {
  const p = nyParts(now);
  const wd = new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay(); // 0 Sun
  const back = (wd + 6) % 7;
  const mon = new Date(Date.UTC(p.year, p.month - 1, p.day - back));
  return `W${mon.getUTCFullYear()}-${String(mon.getUTCMonth() + 1).padStart(2, '0')}-${String(mon.getUTCDate()).padStart(2, '0')}`;
}
function prevDayKey(key) {
  const { y, m, d } = ymd(key);
  const t = new Date(Date.UTC(y, m - 1, d - 1));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`;
}

function materialize(def) {
  const s = ymd(def.start), e = ymd(def.end);
  const endNext = new Date(Date.UTC(e.y, e.m - 1, e.d + 1));
  return { ...def, startsAt: nyLocalToUtc(s.y, s.m, s.d), endsAt: nyLocalToUtc(endNext.getUTCFullYear(), endNext.getUTCMonth() + 1, endNext.getUTCDate()) };
}
/** Season containing `now` (explicit list first, else auto quarter). endsAt is exclusive. */
export function seasonFor(now) {
  for (const def of SEASONS) {
    const s = materialize(def);
    if (now >= s.startsAt && now < s.endsAt) return s;
  }
  const p = nyParts(now);
  // Quarters start Feb(2), May(5), Aug(8), Nov(11).
  let qm = [2, 5, 8, 11].filter((m) => m <= p.month).pop();
  let y = p.year;
  if (!qm) { qm = 11; y -= 1; }
  const endM = qm + 3 > 12 ? qm + 3 - 12 : qm + 3, endY = qm + 3 > 12 ? y + 1 : y;
  const startsAt = nyLocalToUtc(y, qm, 1), endsAt = nyLocalToUtc(endY, endM, 1);
  const n = (y * 4 + [2, 5, 8, 11].indexOf(qm));
  const id = `auto-${y}-${String(qm).padStart(2, '0')}`;
  return { id, name: `Bonus Season · ${AUTO_FLAVORS[n % AUTO_FLAVORS.length]}`, start: `${y}-${String(qm).padStart(2, '0')}-01`, startsAt, endsAt, tagline: 'Auto-baked season. Fresh-ish.' };
}

// ---------- tiers ----------
export function xpForTier(i) { return 100 + 20 * i; } // XP to go from tier i to i+1
export function cumulativeXp(tier) { let s = 0; for (let i = 0; i < tier; i++) s += xpForTier(i); return s; }
export function tierForXp(xp) {
  let t = 0, need = 0;
  while (t < TIER_COUNT && xp >= need + xpForTier(t)) { need += xpForTier(t); t++; }
  return t;
}

const PART_KEYS = ['eng', 'tir', 'bod', 'seat'];
/** Reward for reaching tier n (1-based). Cash is "minutes of current income" with a floor so it stays relevant late. */
export function tierReward(n) {
  if (n === 30) return { cosmetic: 'title-schmear', cashMin: 120, label: 'Supreme Schmear Lord title + 2h of income' };
  if (n === 25) return { cosmetic: 'paint-everything', boost: 'beef-weck', label: 'Everything Bagel Speckle paint + Beef on Weck Power Hour' };
  if (n === 20) return { cosmetic: 'title-bagel', cashMin: 60, label: 'Bagel Baron title + 1h of income' };
  if (n === 15) return { cosmetic: 'paint-bluecheese', boost: 'snow-day', label: 'Blue Cheese Blue paint + Lake-Effect Panic Orders' };
  if (n === 10) return { cosmetic: 'paint-snowplow', part: { k: 'eng', t: 2 }, label: 'Snowplow Yellow paint + L3 Engine part' };
  if (n === 5) return { cosmetic: 'title-pothole', boost: 'wing-rush', label: 'Pothole Whisperer title + Wing Sauce Rush' };
  if (n === 7) return { turbo: 'x5-1h', label: 'Turbo ×5 · 1 hour' };
  if (n === 12) return { turbo: 'x10-1h', label: 'Turbo ×10 · 1 hour' };
  if (n === 18) return { turbo: 'x5-24h', label: 'Turbo ×5 · 24 hours' };
  if (n === 22) return { turbo: 'x25-1h', label: 'Turbo ×25 · 1 hour' };
  if (n === 28) return { turbo: 'x10-24h', label: 'Turbo ×10 · 24 hours' };
  if (n % 4 === 0) return { part: { k: PART_KEYS[(n / 4) % 4], t: n >= 16 ? 2 : 1 }, label: `L${n >= 16 ? 3 : 2} ${['Engine', 'Tires', 'Body', 'Seats'][(n / 4) % 4]} part` };
  if (n % 3 === 0) return { boost: n % 2 ? 'loganberry' : 'sal-coupon', label: n % 2 ? 'Loganberry Sugar High boost' : 'Sal’s Expired Coupon boost' };
  return { cashMin: 10 + n, label: `${10 + n} min of fleet income` };
}
export const CASH_FLOOR_PER_MIN = 40; // early players still get a meaningful bag

// ---------- tasks ----------
const T = (id, text, counter, target, xp) => Object.freeze({ id, text, counter, target, xp });
/** target(fleet) returns a goal sized to the player's current fleet. */
export const DAILY_POOL = Object.freeze([
  T('d-del', 'Complete {n} deliveries', 'del', (f) => Math.min(200, 6 + f * 4), 60),
  T('d-earn', 'Earn ${n} from trips', 'earn', (f, r) => niceRound(Math.max(500, r * 45)), 60),
  T('d-miles', 'Drive {n} miles', 'miles', (f) => Math.min(300, 3 + f * 2), 50),
  T('d-collect', 'Collect the stash once', 'collect', () => 1, 30),
  T('d-dashcam', 'Watch a dashcam (supervise the chaos)', 'dashcam', () => 1, 30),
  T('d-alerts', 'Read your drivers’ call-ins', 'callins', () => 1, 25),
  T('d-merge', 'Merge {n} parts', 'merge', () => 2, 50),
  T('d-quest', 'Claim {n} sidequest part', 'quest', () => 1, 50),
  T('d-upgrade', 'Buy any upgrade or shop wrench', 'upgrade', () => 1, 40),
  T('d-boost', 'Pop a boost', 'boost', () => 1, 35),
  T('d-crate', 'Open a junkyard crate', 'crate', () => 1, 35),
]);
export const WEEKLY_POOL = Object.freeze([
  T('w-del', 'Complete {n} deliveries this week', 'del', (f) => Math.min(2000, 60 + f * 30), 300),
  T('w-earn', 'Earn ${n} this week', 'earn', (f, r) => niceRound(Math.max(10000, r * 600)), 300),
  T('w-stage', 'Certify {n} stage-up', 'stageUp', () => 1, 350),
  T('w-car', 'Buy {n} car', 'buyCar', () => 1, 250),
  T('w-quest', 'Claim {n} sidequest parts', 'quest', () => 5, 300),
  T('w-miles', 'Drive {n} miles this week', 'miles', (f) => Math.min(3000, 40 + f * 15), 300),
]);
export const CHECKIN_XP = (streak) => 15 + 5 * Math.min(7, streak);

export function niceRound(x) {
  if (x < 1000) return Math.round(x / 50) * 50;
  const p = Math.pow(10, Math.floor(Math.log10(x)) - 1);
  return Math.round(x / p) * p;
}

export function pickTasks(pool, key, count) {
  const idx = pool.map((_, i) => i);
  const out = [];
  let seed = hashSeed('bagel-tasks', key);
  while (out.length < Math.min(count, pool.length)) {
    seed = hashSeed(seed, out.length);
    const j = seed % idx.length;
    out.push(pool[idx.splice(j, 1)[0]]);
  }
  return out;
}

export function emptyPass(now) {
  const s = seasonFor(now);
  return { v: PASS_V, seasonId: s.id, xp: 0, claimed: [], streak: 0, lastCheckIn: '', daily: { key: dayKey(now), c: {}, done: [], targets: {} }, weekly: { key: weekKey(now), c: {}, done: [], targets: {} }, archive: [], bonusClaimed: 0 };
}

/** Ensures shape, rolls day/week, and resets the season if it changed. Returns any season-reset payout summary. */
export function ensurePass(S, now, { onReset } = {}) {
  if (!S.pass || S.pass.v !== PASS_V) S.pass = emptyPass(now);
  const P = S.pass;
  P.claimed = Array.isArray(P.claimed) ? P.claimed.filter(Number.isInteger) : [];
  P.archive = Array.isArray(P.archive) ? P.archive : [];
  if (!Number.isFinite(P.xp)) P.xp = 0;
  const s = seasonFor(now);
  let reset = null;
  if (P.seasonId !== s.id) {
    const reached = tierForXp(P.xp);
    const unclaimed = [];
    for (let n = 1; n <= reached; n++) if (!P.claimed.includes(n)) unclaimed.push(n);
    reset = { from: P.seasonId, to: s.id, xp: P.xp, tier: reached, unclaimed };
    P.archive.unshift({ seasonId: P.seasonId, xp: P.xp, tier: reached, endedAt: now });
    P.archive = P.archive.slice(0, 12);
    P.seasonId = s.id; P.xp = 0; P.claimed = []; P.bonusClaimed = 0;
    if (onReset) onReset(reset);
  }
  const dk = dayKey(now), wk = weekKey(now);
  if (!P.daily || P.daily.key !== dk) P.daily = { key: dk, c: {}, done: [], targets: {} };
  if (!P.weekly || P.weekly.key !== wk) P.weekly = { key: wk, c: {}, done: [], targets: {} };
  return { pass: P, season: s, reset };
}

export function currentTasks(S, now, { fleet = 1, ratePerMin = 0 } = {}) {
  const { pass } = ensurePass(S, now);
  const mk = (list, bucket) => list.map((t) => {
    if (!Number.isFinite(bucket.targets[t.id])) bucket.targets[t.id] = t.target(Math.max(1, fleet), Math.max(0, ratePerMin)); // frozen once seen today
    const target = bucket.targets[t.id];
    const have = bucket.c[t.counter] || 0;
    return { id: t.id, text: t.text.replace('{n}', target.toLocaleString('en-US')), counter: t.counter, target, have: Math.min(have, target), xp: t.xp, done: bucket.done.includes(t.id), ready: have >= target && !bucket.done.includes(t.id) };
  });
  return {
    daily: mk(pickTasks(DAILY_POOL, pass.daily.key, DAILY_TASK_COUNT), pass.daily),
    weekly: mk(pickTasks(WEEKLY_POOL, pass.weekly.key, WEEKLY_TASK_COUNT), pass.weekly),
  };
}

/** Bump a counter for both daily and weekly buckets. */
export function trackPass(S, counter, amount = 1, now) {
  if (!Number.isFinite(amount) || amount <= 0) return;
  const { pass } = ensurePass(S, now);
  pass.daily.c[counter] = (pass.daily.c[counter] || 0) + amount;
  pass.weekly.c[counter] = (pass.weekly.c[counter] || 0) + amount;
}

export function addPassXp(S, xp, now) {
  if (!Number.isFinite(xp) || xp <= 0) return { before: 0, after: 0 };
  const { pass } = ensurePass(S, now);
  const before = tierForXp(pass.xp);
  pass.xp += xp;
  return { before, after: tierForXp(pass.xp) };
}

export function claimTask(S, taskId, now, opts = {}) {
  const tasks = currentTasks(S, now, opts);
  const all = [...tasks.daily.map((t) => ({ ...t, bucket: 'daily' })), ...tasks.weekly.map((t) => ({ ...t, bucket: 'weekly' }))];
  const t = all.find((x) => x.id === taskId);
  if (!t) return { ok: false, error: 'That task is not on today’s board.' };
  if (t.done) return { ok: false, error: 'Already claimed.' };
  if (!t.ready) return { ok: false, error: 'Not finished yet.' };
  S.pass[t.bucket].done.push(t.id);
  const tiers = addPassXp(S, t.xp, now);
  return { ok: true, xp: t.xp, ...tiers };
}

export function checkIn(S, now) {
  const { pass } = ensurePass(S, now);
  const dk = dayKey(now);
  if (pass.lastCheckIn === dk) return { ok: false, error: 'Already clocked in today. Sal says go home.' };
  pass.streak = pass.lastCheckIn === prevDayKey(dk) ? (pass.streak || 0) + 1 : 1;
  pass.lastCheckIn = dk;
  const xp = CHECKIN_XP(pass.streak);
  const tiers = addPassXp(S, xp, now);
  return { ok: true, xp, streak: pass.streak, ...tiers };
}

export function passSummary(S, now) {
  const { pass, season } = ensurePass(S, now);
  const tier = tierForXp(pass.xp);
  const into = pass.xp - cumulativeXp(tier);
  const need = tier < TIER_COUNT ? xpForTier(tier) : BONUS_XP_PER_SCHMEAR;
  const bonusAvail = tier >= TIER_COUNT ? Math.floor((pass.xp - cumulativeXp(TIER_COUNT)) / BONUS_XP_PER_SCHMEAR) - (pass.bonusClaimed || 0) : 0;
  const claimable = [];
  for (let n = 1; n <= tier; n++) if (!pass.claimed.includes(n)) claimable.push(n);
  return { season, tier, xp: pass.xp, into: tier < TIER_COUNT ? into : (pass.xp - cumulativeXp(TIER_COUNT)) % BONUS_XP_PER_SCHMEAR, need, claimable, bonusAvail, daysLeft: Math.max(0, Math.ceil((season.endsAt - now) / 86400e3)), streak: pass.streak || 0, checkedIn: pass.lastCheckIn === dayKey(now) };
}

/** Resolve a tier reward to concrete grant values (cash computed from rate with a floor). */
export function resolveTierReward(n, ratePerMin = 0) {
  const r = tierReward(n);
  const out = { ...r };
  if (r.cashMin) out.cash = Math.round(Math.max(CASH_FLOOR_PER_MIN, ratePerMin) * r.cashMin);
  delete out.cashMin;
  return out;
}

export function claimTier(S, n, now, { ratePerMin = 0, grant } = {}) {
  const { pass } = ensurePass(S, now);
  if (!Number.isInteger(n) || n < 1 || n > TIER_COUNT) return { ok: false, error: 'No such tier.' };
  if (tierForXp(pass.xp) < n) return { ok: false, error: 'Tier not reached yet.' };
  if (pass.claimed.includes(n)) return { ok: false, error: 'Already claimed.' };
  pass.claimed.push(n);
  const reward = resolveTierReward(n, ratePerMin);
  const summary = grant ? grant(reward) : '';
  return { ok: true, tier: n, reward, summary };
}

export function claimBonusSchmear(S, now, { ratePerMin = 0, grant } = {}) {
  const sum = passSummary(S, now);
  if (sum.bonusAvail <= 0) return { ok: false, error: 'No bonus schmear ready.' };
  S.pass.bonusClaimed = (S.pass.bonusClaimed || 0) + 1;
  const reward = { cash: Math.round(Math.max(CASH_FLOOR_PER_MIN, ratePerMin) * 20) };
  return { ok: true, reward, summary: grant ? grant(reward) : '' };
}
