/**
 * Goals ladder, boosts and cosmetics — the "things to look forward to" layer.
 * DOM-free. Rewards are free game rewards only (no real money).
 * Legacy milestone ids (hire, t3, fleet3, st2, half, sport) are preserved so old
 * saves never get paid twice.
 */
export const ECON_V = 1;
const TURBO_IDS = new Set(['x5-1h', 'x10-1h', 'x25-1h', 'x5-24h', 'x10-24h', 'x25-24h']);

const G = (id, title, metric, target, reward, joke) => Object.freeze({ id, title, metric, target, reward: Object.freeze(reward), joke });

/** Front-loaded early (fast ramp), huge-but-far late (steep). */
export const GOALS = Object.freeze([
  G('del1', 'First hot bag delivered', 'deliveries', 1, { cash: 300, xp: 20 }, 'The customer said “finally.” It took eleven seconds. They still said “finally.”'),
  G('hire', 'Hire your first driver', 'drivers', 1, { cash: 250, xp: 20 }, 'They have a license. Probably.'),
  G('fleet2', 'Own 2 cars', 'cars', 2, { cash: 400, xp: 25 }, 'A fleet is technically two of anything.'),
  G('merge1', 'Merge two cars', 'carMerges', 1, { cash: 500, xp: 25 }, 'Sal welded two Hatchbacks into a Sedan. The seam whistles at 40 mph.'),
  G('del5', '5 deliveries', 'deliveries', 5, { cash: 700, xp: 30 }, 'Word on Hertel is you exist.'),
  G('del10', '10 deliveries', 'deliveries', 10, { cash: 900, xp: 30 }, 'Ten bags. Zero spills. One “incident” we do not discuss.'),
  G('fleet3', 'Own 3 cars', 'cars', 3, { cash: 1200, xp: 40 }, 'Three cars. One working horn.'),
  G('fleet4', 'Own 4 cars', 'cars', 4, { cash: 1500, xp: 40 }, 'Your driveway is now a lot. Your neighbor is now a lawyer.'),
  G('t3', 'Make a level 3 part', 'bestPart', 2, { cash: 600, xp: 30 }, 'Two bad parts make one less bad part.'),
  G('del25', '25 deliveries', 'deliveries', 25, { cash: 2000, xp: 50, boost: 'wing-rush' }, 'The wing sauce is in your bloodstream now.'),
  G('fleet5', 'Own 5 cars', 'cars', 5, { cash: 3000, xp: 60 }, 'Sal the mechanic has noticed you. Sal is excited. That is bad.'),
  G('grade1', 'Open the Grade 1 shop', 'grade', 1, { cash: 2500, xp: 80, cosmetic: 'title-tarp' }, 'Congratulations on your tire fire.'),
  G('st2', 'First Stage 2 car', 'maxStage', 2, { cash: 6000, xp: 80 }, 'Now accepting humans. Also one confused goose.'),
  G('earn10k', 'Earn $10K lifetime', 'earned', 10000, { cash: 1500, xp: 60 }, 'Your accountant is a shoebox. The shoebox is proud.'),
  G('del100', '100 deliveries', 'deliveries', 100, { cash: 6000, xp: 100, boost: 'sal-coupon' }, 'A Bills fan cried. Unrelated, but nice.'),
  G('miles100', 'Drive 100 miles', 'miles', 100, { cash: 3000, xp: 80, cosmetic: 'paint-wingsauce' }, 'The odometer filed a complaint.'),
  G('fleet10', 'Own 10 cars', 'cars', 10, { cash: 15000, xp: 150 }, 'You now own a parking problem.'),
  G('half', 'Reach 50% market share', 'share', 50, { cash: 25000, xp: 150 }, 'Speedy Spoon Co. changed their logo to a sad spoon.'),
  G('st3', 'First Stage 3 car', 'maxStage', 3, { cash: 20000, xp: 150 }, 'The VIP chaos cart has a mini fridge. It holds one (1) pickle.'),
  G('sport', 'Buy a Sport Coupe', 'bestModel', 4, { cash: 40000, xp: 200, cosmetic: 'paint-zubaz' }, 'It goes 0–60 in “please don’t.”'),
  G('del500', '500 deliveries', 'deliveries', 500, { cash: 40000, xp: 250, boost: 'snow-day' }, 'You have personally fed half of Cheektowaga.'),
  G('earn1m', 'Earn $1M lifetime', 'earned', 1e6, { cash: 50000, xp: 250, cosmetic: 'title-duke' }, 'Millionaire, on paper. The paper is a taco-joint napkin.'),
  G('grade2', 'Open the Grade 2 shop', 'grade', 2, { cash: 100000, xp: 300 }, 'The tarp has tenure now.'),
  G('miles1000', 'Drive 1,000 miles', 'miles', 1000, { cash: 75000, xp: 300 }, 'That is Buffalo to Florida, except you never left the 716.'),
  G('st4', 'First Stage 4 car', 'maxStage', 4, { cash: 150000, xp: 350 }, 'Executive circus: the clowns wear ties.'),
  G('fleet25', 'Own 25 cars', 'cars', 25, { cash: 250000, xp: 400, cosmetic: 'paint-chrome' }, 'Your lot is visible from space. NASA is concerned.'),
  G('exec', 'Buy an Executive', 'bestModel', 5, { cash: 300000, xp: 400 }, 'Comes with a briefcase. The briefcase is empty and judgmental.'),
  G('missions10', 'Ace 10 ride missions', 'missions', 10, { cash: 50000, xp: 300 }, 'Your riders have stories. Your lawyers have questions.'),
  G('del2500', '2,500 deliveries', 'deliveries', 2500, { cash: 500000, xp: 500 }, 'You are now legally a Buffalo landmark.'),
  G('grade3', 'Open the Grade 3 shop', 'grade', 3, { cash: 2000000, xp: 600, cosmetic: 'title-baron' }, 'Hydraulic lift made of hope and two milk crates.'),
  G('st5', 'First Stage 5 car', 'maxStage', 5, { cash: 1000000, xp: 600 }, 'Legendary rustbucket. Historians weep.'),
  G('limo', 'Buy a Stretch Limo', 'bestModel', 6, { cash: 3000000, xp: 700 }, 'The hot tub is cold. The hot tub has always been cold.'),
  G('earn100m', 'Earn $100M lifetime', 'earned', 1e8, { cash: 5000000, xp: 800 }, 'The shoebox upgraded to a slightly bigger shoebox.'),
  G('fleet40', 'Own 40 cars', 'cars', 40, { cash: 5000000, xp: 900 }, 'You are now the traffic you complain about.'),
  G('missions30', 'Ace all 30 ride missions', 'missions', 30, { cash: 2000000, xp: 1000, cosmetic: 'title-potus' }, 'You survived the brotato. America thanks you, quietly.'),
  G('owned', 'Buy out Speedy Spoon Co.', 'share', 100, { cash: 1000000, xp: 1000 }, 'Their spoon is your spoon now.'),
  G('grade4', 'Open the Grade 4 shop', 'grade', 4, { cash: 20000000, xp: 1500, cosmetic: 'paint-gold' }, 'Almost a real shop. The raccoon got promoted.'),
  G('truck', 'Buy an Armored Wing Truck', 'bestModel', 7, { cash: 50000000, xp: 2000, cosmetic: 'title-wingking' }, 'Bulletproof. Saucproof. Not raccoon-proof.'),
]);

export const BOOSTS = Object.freeze({
  'wing-rush': Object.freeze({ id: 'wing-rush', name: 'Wing Sauce Rush', mul: 1.25, ms: 30 * 60e3, joke: 'Drivers hydrated exclusively with blue cheese. +25% trip pay.' }),
  'sal-coupon': Object.freeze({ id: 'sal-coupon', name: 'Sal’s Expired Coupon', mul: 1.5, ms: 15 * 60e3, joke: 'Expired in 2009. Nobody checks. +50% trip pay.' }),
  'snow-day': Object.freeze({ id: 'snow-day', name: 'Lake-Effect Panic Orders', mul: 1.4, ms: 45 * 60e3, joke: 'Six inches forecast. Everyone ordered eggs and milk and nachos. +40%.' }),
  'loganberry': Object.freeze({ id: 'loganberry', name: 'Loganberry Sugar High', mul: 1.2, ms: 60 * 60e3, joke: 'Drivers are vibrating at a frequency only dogs can hear. +20%.' }),
  'express-bags': Object.freeze({ id: 'express-bags', name: 'Express Bags', mul: 1, waitMul: 0.5, ms: 20 * 60e3, joke: 'Restaurants hand bags out the window like a relay race. Pickup waits halved (speed limits still obeyed).' }),
  'tip-jar': Object.freeze({ id: 'tip-jar', name: 'Tip Jar Glow-Up', mul: 1.1, ms: 30 * 60e3, joke: 'Someone wrote “BE NICE” on the jar in Sharpie. +10% trip pay.' }),
  'couch-cash': Object.freeze({ id: 'couch-cash', name: 'Couch Cushion Cash', mul: 1.05, ms: 2 * 3600e3, joke: 'Drivers found $3.40 in seat cushions and feel rich. +5% trip pay.' }),
  'beef-weck': Object.freeze({ id: 'beef-weck', name: 'Beef on Weck Power Hour', mul: 2, ms: 10 * 60e3, joke: 'Salt crystals act as performance enhancers. 2× trip pay, briefly.' }),
});

export const COSMETICS = Object.freeze({
  'paint-wingsauce': Object.freeze({ id: 'paint-wingsauce', kind: 'paint', name: 'Wing Sauce Orange', color: '#ff5a1f' }),
  'paint-zubaz': Object.freeze({ id: 'paint-zubaz', kind: 'paint', name: 'Zebra Sweatpants Stripe', color: '#c8102e' }),
  'paint-chrome': Object.freeze({ id: 'paint-chrome', kind: 'paint', name: 'Hubcap Chrome', color: '#cfd8dc' }),
  'paint-gold': Object.freeze({ id: 'paint-gold', kind: 'paint', name: '24k Rust Gold', color: '#ffc72c' }),
  'paint-snowplow': Object.freeze({ id: 'paint-snowplow', kind: 'paint', name: 'Snowplow Yellow', color: '#ffe100' }),
  'paint-bluecheese': Object.freeze({ id: 'paint-bluecheese', kind: 'paint', name: 'Blue Cheese Blue', color: '#5b8fd9' }),
  'paint-everything': Object.freeze({ id: 'paint-everything', kind: 'paint', name: 'Everything Bagel Speckle', color: '#d9b77e' }),
  'title-tarp': Object.freeze({ id: 'title-tarp', kind: 'title', name: 'Tarp Tycoon' }),
  'title-duke': Object.freeze({ id: 'title-duke', kind: 'title', name: 'Duke of Delaware Ave' }),
  'title-baron': Object.freeze({ id: 'title-baron', kind: 'title', name: 'Baron of the Skyway' }),
  'title-potus': Object.freeze({ id: 'title-potus', kind: 'title', name: 'Brotato Survivor' }),
  'title-wingking': Object.freeze({ id: 'title-wingking', kind: 'title', name: 'Wing King of the 716' }),
  'title-bagel': Object.freeze({ id: 'title-bagel', kind: 'title', name: 'Bagel Baron' }),
  'title-schmear': Object.freeze({ id: 'title-schmear', kind: 'title', name: 'Supreme Schmear Lord' }),
  'title-pothole': Object.freeze({ id: 'title-pothole', kind: 'title', name: 'Pothole Whisperer' }),
});

export function ensureEcon(S) {
  if (!S.econ || typeof S.econ !== 'object') S.econ = {};
  const e = S.econ;
  e.v = ECON_V;
  if (!Number.isInteger(e.slots)) e.slots = null; // resolved by garageSlots()
  if (!e.boostInv || typeof e.boostInv !== 'object') e.boostInv = {};
  if (!e.activeBoost || typeof e.activeBoost !== 'object') e.activeBoost = null;
  if (!e.crates || typeof e.crates !== 'object') e.crates = { day: '', bought: 0 };
  if (!Array.isArray(e.minutes)) e.minutes = []; // [[minuteIndex, amount]] rolling ledger
  if (!Number.isFinite(e.spent)) e.spent = 0;
  if (!S.cosmetics || typeof S.cosmetics !== 'object') S.cosmetics = { owned: [], paint: null, title: null };
  S.cosmetics.owned = Array.isArray(S.cosmetics.owned) ? S.cosmetics.owned.filter((id) => COSMETICS[id]) : [];
  if (S.cosmetics.paint && !S.cosmetics.owned.includes(S.cosmetics.paint)) S.cosmetics.paint = null;
  if (S.cosmetics.title && !S.cosmetics.owned.includes(S.cosmetics.title)) S.cosmetics.title = null;
  if (!S.miles || typeof S.miles !== 'object') S.miles = {};
  S.st ||= {};
  for (const k of ['play', 'del', 'fired', 'disp', 'earned', 'scams', 'meters', 'questsClaimed', 'carsBought', 'hires', 'stageUps', 'merges', 'callinsRead', 'eventsSeen', 'boostsUsed', 'peakRate', 'cratesOpened', 'carsSold']) {
    if (!Number.isFinite(S.st[k])) S.st[k] = 0;
  }
  return e;
}

export function goalMetric(S, metric) {
  const cars = (S.cars || []).filter((c) => c && c.status !== 'totaled');
  switch (metric) {
    case 'deliveries': return S.st?.del || 0;
    case 'drivers': return (S.drivers || []).length;
    case 'cars': return cars.length;
    case 'bestPart': return S.best || 0;
    case 'grade': return S.shop?.grade || 0;
    case 'maxStage': return cars.reduce((m, c) => Math.max(m, ((c.stage) | 0) + 1), 0);
    case 'earned': return S.st?.earned || 0;
    case 'miles': return (S.st?.meters || 0) / 1609.344;
    case 'share': return S.share || 0;
    case 'bestModel': return cars.reduce((m, c) => Math.max(m, (c.m | 0)), -1);
    case 'carMerges': return S.st?.carMerges || 0;
    case 'missions': return (S.entertain?.completed || []).length;
    default: return 0;
  }
}

export function goalProgress(S, goal) {
  const have = goalMetric(S, goal.metric);
  return { have, target: goal.target, frac: Math.max(0, Math.min(1, have / goal.target)), done: !!S.miles?.[goal.id] };
}

/** Grant a reward bundle. Returns a human summary. */
export function grantReward(S, reward = {}, { addXp } = {}) {
  ensureEcon(S);
  const bits = [];
  if (reward.cash) { S.cash = (S.cash || 0) + reward.cash; bits.push('+$' + Math.round(reward.cash).toLocaleString('en-US')); }
  if (reward.xp && addXp) { addXp(reward.xp); bits.push('+' + reward.xp + ' XP'); }
  if (reward.boost && BOOSTS[reward.boost]) { S.econ.boostInv[reward.boost] = (S.econ.boostInv[reward.boost] || 0) + 1; bits.push(BOOSTS[reward.boost].name); }
  if (reward.turbo && TURBO_IDS.has(reward.turbo)) { S.econ.turboInv ||= {}; S.econ.turboInv[reward.turbo] = (S.econ.turboInv[reward.turbo] || 0) + 1; bits.push('Turbo ' + reward.turbo.replace('-', ' · ')); }
  if (reward.tokens > 0) { S.tokens ||= { v: 1, balance: 0, earned: 0, spent: 0, tx: [], history: [] }; S.tokens.balance = Math.max(0, Math.floor((S.tokens.balance || 0) + reward.tokens)); S.tokens.earned = (S.tokens.earned || 0) + Math.floor(reward.tokens); bits.push(`+${Math.floor(reward.tokens)} Hot Tokens`); }
  if (reward.cosmetic && COSMETICS[reward.cosmetic]) {
    if (!S.cosmetics.owned.includes(reward.cosmetic)) S.cosmetics.owned.push(reward.cosmetic);
    bits.push(COSMETICS[reward.cosmetic].name);
  }
  if (reward.part && Array.isArray(S.inv)) {
    const slot = S.inv.indexOf(null);
    if (slot >= 0) { S.inv[slot] = { k: reward.part.k, t: reward.part.t }; S.best = Math.max(S.best || 0, reward.part.t); bits.push(`L${reward.part.t + 1} part`); }
    else { S.cash = (S.cash || 0) + 500 * (reward.part.t + 1); bits.push('bin full → $' + 500 * (reward.part.t + 1)); }
  }
  return bits.join(' · ');
}

/** Check and auto-grant newly completed goals. Returns array of {goal, summary}. */
export function checkGoals(S, opts = {}) {
  ensureEcon(S);
  const out = [];
  for (const g of GOALS) {
    if (S.miles[g.id]) continue;
    if (goalMetric(S, g.metric) >= g.target) {
      S.miles[g.id] = 1;
      out.push({ goal: g, summary: grantReward(S, g.reward, opts) });
    }
  }
  return out;
}

export function nextGoals(S, n = 3) {
  return GOALS.filter((g) => !S.miles?.[g.id]).slice(0, n);
}

// ---------- boosts ----------
export function activeBoostMul(S, now) {
  const b = S?.econ?.activeBoost;
  if (!b || !Number.isFinite(b.until) || !(now < b.until) || !(now >= (b.from ?? -Infinity))) return 1;
  return Number.isFinite(b.mul) && b.mul > 0 ? b.mul : 1;
}
/** Pickup/dropoff wait multiplier from the active boost (never touches road speeds). */
export function activeBoostWaitMul(S, now) {
  const b = S?.econ?.activeBoost;
  if (!b || !Number.isFinite(b.until) || !(now < b.until) || !(now >= (b.from ?? -Infinity))) return 1;
  const w = BOOSTS[b.id]?.waitMul;
  return Number.isFinite(w) && w > 0 ? w : 1;
}
export function activateBoost(S, id, now) {
  ensureEcon(S);
  const def = BOOSTS[id];
  if (!def) return { ok: false, error: 'Unknown boost.' };
  if (!((S.econ.boostInv[id] || 0) > 0)) return { ok: false, error: 'You do not own that boost.' };
  if (S.econ.activeBoost && now < S.econ.activeBoost.until && now >= (S.econ.activeBoost.from ?? -Infinity)) return { ok: false, error: 'A boost is already running. Drivers can only handle one sugar high.' };
  S.econ.boostInv[id]--;
  S.econ.activeBoost = { id, mul: def.mul, from: now, until: now + def.ms };
  S.st.boostsUsed = (S.st.boostsUsed || 0) + 1;
  return { ok: true, def, until: now + def.ms };
}

// ---------- cosmetics ----------
export function equipCosmetic(S, id) {
  ensureEcon(S);
  const c = COSMETICS[id];
  if (!c || !S.cosmetics.owned.includes(id)) return { ok: false, error: 'Not owned.' };
  if (c.kind === 'paint') S.cosmetics.paint = S.cosmetics.paint === id ? null : id;
  if (c.kind === 'title') S.cosmetics.title = S.cosmetics.title === id ? null : id;
  return { ok: true, def: c };
}
export function paintColor(S) {
  const id = S?.cosmetics?.paint;
  return id && COSMETICS[id]?.color || null;
}
export function playerTitle(S) {
  const id = S?.cosmetics?.title;
  return id && COSMETICS[id]?.name || 'Unlicensed Hustler';
}
