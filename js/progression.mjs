/**
 * Steep progression curve — DOM-free GAME TUNING.
 *
 * Shape: the first few cars/hires come in minutes (start cash + cheap hatchbacks +
 * starter goals), then every axis compounds: per-model repeat markup, garage-lot
 * slots, hire fees, stage certification (cash AND real shop time), shop grades and
 * top-model dealer waits. Late purchases cost hours-to-days of fleet income.
 *
 * Everything here is pure so node --test can check the curve.
 */
import { MODELS, STAGES, tripNet, isCrateOnlyModel } from './economy.mjs';
import { BASE_SPEED_SCALE } from './turbo.mjs';

export const PROGRESSION_V = 1;

/** Estimated minutes of DRIVING SIM per completed trip (drive + pickup/dropoff waits). Estimate only. */
export const TRIP_SIM_MINUTES_EST = 5;
/** Real minutes per trip at the 2× base driving speed (turbo boosters excluded from estimates). */
export const TRIP_MINUTES_EST = TRIP_SIM_MINUTES_EST / BASE_SPEED_SCALE;
/** Typical driver cut used by estimates (real applicants are 18–40%). */
export const EST_DRIVER_CUT = 30;

// ---------- cars ----------
export const CAR_REPEAT_GROWTH = 1.09; // each extra copy of the same model
export const FLEET_SIZE_GROWTH = 1.035; // every car you own makes Sal's "paperwork fee" worse

/** Shop grade needed before a model can be bought (index-aligned with MODELS). */
export const MODEL_UNLOCK_GRADE = Object.freeze([0, 0, 0, 0, 1, 2, 3, 4, 99]);
/** Real-time dealer wait (ms) before a new car can start working. */
export const MODEL_DELIVERY_MS = Object.freeze([0, 0, 60e3, 5 * 60e3, 30 * 60e3, 2 * 3600e3, 6 * 3600e3, 12 * 3600e3, 0]);
export const DEALER_EXCUSES = Object.freeze([
  'Sal is driving it over from Cheektowaga. Sal stops for every garage sale.',
  'The car is “being detailed.” A raccoon is living in it and has rights.',
  'Shipping from Lackawanna by flatbed pulled by a slightly bigger flatbed.',
  'The dealer lost the keys inside a taco bag. Search party formed.',
  'Paperwork is notarized by a guy named Notary Steve. Steve is on lunch since 2019.',
  'Car is stuck behind a parade nobody scheduled.',
]);

export function modelUnlocked(S, i) {
  if (isCrateOnlyModel(i)) return false;
  const need = MODEL_UNLOCK_GRADE[i] ?? 0;
  return ((S?.shop?.grade) | 0) >= need;
}

export function carPrice(i, ownedOfModel = 0, fleetSize = 0) {
  const base = MODELS[i]?.[1];
  if (!Number.isFinite(base)) return Infinity;
  return Math.round(base * Math.pow(CAR_REPEAT_GROWTH, ownedOfModel) * Math.pow(FLEET_SIZE_GROWTH, Math.max(0, fleetSize - 3)));
}

export function carCostFor(S, i) {
  const cars = (S?.cars || []).filter((c) => c && c.status !== 'totaled');
  return carPrice(i, cars.filter((c) => c.m === i).length, cars.length);
}

// ---------- garage lot slots ----------
export const START_SLOTS = 4;
export const MAX_SLOTS = 50;
export const SLOT_BASE = 1500;
export const SLOT_GROWTH = 1.2;

/** Cost to buy the NEXT slot when you currently own `slots`. */
export function slotCost(slots) {
  if (slots >= MAX_SLOTS) return Infinity;
  return Math.round(SLOT_BASE * Math.pow(SLOT_GROWTH, Math.max(0, slots - START_SLOTS)));
}
export function garageSlots(S) {
  const live = (S?.cars || []).filter((c) => c && c.status !== 'totaled').length;
  const raw = Number.isInteger(S?.econ?.slots) ? S.econ.slots : START_SLOTS;
  return Math.max(START_SLOTS, Math.min(MAX_SLOTS, Math.max(raw, live)));
}

// ---------- drivers ----------
export const HIRE_BASE = 150;
export const HIRE_GROWTH = 1.18;
export function hireFeeCurve(driverCount, quality01 = 0.5) {
  return Math.floor(HIRE_BASE * Math.pow(HIRE_GROWTH, driverCount) * (0.7 + quality01));
}

// ---------- stage certification ----------
/** Cash per target display stage (index = target car.stage, 1..4). */
export const STAGE_CERT_BASE = Object.freeze([0, 1500, 12000, 90000, 600000]);
/** Real shop time per target stage, before shop speed bonuses. */
export const STAGE_SHOP_MS = Object.freeze([0, 2 * 60e3, 20 * 60e3, 2 * 3600e3, 8 * 3600e3]);
export const STAGE_MODEL_SCALE = 0.35;

export function stageCertCost(car) {
  const to = ((car?.stage) | 0) + 1;
  if (to >= STAGES.length) return Infinity;
  return Math.round(STAGE_CERT_BASE[to] * (1 + STAGE_MODEL_SCALE * ((car?.m) | 0)));
}
export function stageShopMs(car, speedMul = 1) {
  const to = ((car?.stage) | 0) + 1;
  if (to >= STAGES.length) return Infinity;
  return Math.max(30e3, Math.round(STAGE_SHOP_MS[to] / Math.max(1, speedMul)));
}
/** Progressive parts gate: display Stage N needs every part at level >= N (Stage 2 needs L2 … Stage 5 needs L5). */
export function stagePartsReady(car) {
  const to = ((car?.stage) | 0) + 1;
  if (to >= STAGES.length) return false;
  const need = to + 1;
  return ['eng', 'tir', 'bod', 'seat'].every((k) => ((car?.p?.[k]) | 0) >= need);
}

// ---------- fleet upgrades ----------
export const UPGRADES = Object.freeze({
  // 0.8.0 front-loaded: first levels are cheap (a steady early cadence), late levels cost about what they did.
  ads: Object.freeze({ n: 'Billboards', d: '+10% trip pay each level. Your face, on the 190, squinting.', base: 250, m: 1.9, max: 20 }),
  load: Object.freeze({ n: 'Faster pickup', d: '−12% restaurant wait each level. Drivers learn which door the bags come out of.', base: 150, m: 2.1, max: 10 }),
  scav: Object.freeze({ n: 'Quest board ads', d: 'Better sidequest part levels.', base: 200, m: 2.2, max: 10 }),
  hire: Object.freeze({ n: 'Better job ads', d: 'Better applicants (safer, smaller cut).', base: 200, m: 2.35, max: 8 }),
  mgr: Object.freeze({ n: 'Dispatcher', d: 'Auto-handles small disputes', base: 8000, m: 5, max: 3 }),
});
export function upgradeCost(key, level) {
  const u = UPGRADES[key];
  if (!u || level >= u.max) return Infinity;
  return Math.floor(u.base * Math.pow(u.m, level));
}

// ---------- junkyard parts crate (cash -> parts sink) ----------
export const CRATE_BASE = 450;
export const CRATE_GROWTH = 1.22;
export function crateCost(boughtToday) {
  return Math.round(CRATE_BASE * Math.pow(CRATE_GROWTH, Math.max(0, boughtToday | 0)));
}

// ---------- income estimates ----------
export function estCarNetPerMin(m, stage = 0, ads = 0, cut = EST_DRIVER_CUT) {
  const net = tripNet({ m, p: { seat: 0 } }, { cut }, STAGES[stage]?.m || 1, ads, 2.5);
  return net / TRIP_MINUTES_EST;
}

/** Car resale/asset value (used by stats total_wealth and Sell). */
export function carAssetValue(car) {
  if (!car) return 0;
  // 0.8.0: merged/gifted cars are capped at what was actually paid (car.basis), so merge→sell can't print money.
  const list = MODELS[car.m]?.[1] || 0;
  const base = Number.isFinite(car.basis) && car.basis >= 0 ? Math.min(list, car.basis) : list;
  if (car.status === 'totaled') return Math.floor(base * 0.12);
  const stageBonus = 1 + 0.35 * ((car.stage) | 0);
  const wear = Math.max(0, Math.min(1, car.wear || 0));
  const parts = ['eng', 'tir', 'bod', 'seat'].reduce((s, k) => s + ((car.p?.[k]) | 0), 0);
  return Math.floor(base * 0.55 * stageBonus * (1 - 0.3 * wear) + parts * 60);
}

/** Level-1-equivalent parts consumed to reach each target car.stage (progressive gate). */
export const STAGE_PARTS_L1EQ = Object.freeze([0, 8, 8, 16, 32]);
/** Estimated part flow: sidequests (~3 concurrent) plus a share of delivery drops the player taps. */
export const EST_PARTS_PER_HOUR = 4;
export const EST_DROP_PARTS_PER_TRIP = 0.03;
export const SHOP_GRADE_COSTS = Object.freeze([10000, 300000, 8000000, 150000000]);

/**
 * Greedy simulator of the curve. Cash from estimated trips, starter/late goal cash, and an
 * estimated parts flow that gates stage-ups. Ignores events, boosts, pass rewards and tips
 * (those only speed things up). Minutes are minutes of fleet earning time.
 */
export function simulateCurve({ maxMinutes = 60 * 24 * 400, startCash = 7000, goals = [], shopCosts = SHOP_GRADE_COSTS } = {}) {
  const cars = [];
  let cash = startCash, t = 0, slots = START_SLOTS, drivers = 0, grade = 0, ads = 0, parts = 0, deliveries = 0, earned = 0;
  const got = new Set();
  const events = [];
  const mark = (k, extra = {}) => events.push({ k, t, cars: cars.length, rate: rate(), ...extra });
  function rate() { return cars.reduce((s, c) => s + estCarNetPerMin(c.m, c.stage, ads), 0); }
  const countAt = (st) => cars.filter((c) => c.stage + 1 >= st).length;
  const gateMet = (g) => g === 1 ? cars.length >= 5 : g === 2 ? countAt(3) >= 10 : g === 3 ? countAt(4) >= 25 : countAt(5) >= 40;
  const metric = (m) => m === 'deliveries' ? deliveries : m === 'cars' ? cars.length : m === 'drivers' ? drivers : m === 'grade' ? grade
    : m === 'maxStage' ? cars.reduce((x, c) => Math.max(x, c.stage + 1), 0) : m === 'earned' ? earned : m === 'bestModel' ? cars.reduce((x, c) => Math.max(x, c.m), -1) : -Infinity;
  const payGoals = () => { for (const g of goals) if (!got.has(g.id) && metric(g.metric) >= g.target) { got.add(g.id); cash += g.reward?.cash || 0; } };
  const advance = (dt) => { const r = rate(); cash += r * dt; earned += r * dt; const trips = cars.length / TRIP_MINUTES_EST * dt; deliveries += trips; parts += dt / 60 * EST_PARTS_PER_HOUR + trips * EST_DROP_PARTS_PER_TRIP; t += dt; };
  let guard = 0;
  while (t < maxMinutes && grade < 4 && guard++ < 50000) {
    payGoals();
    const opts = [];
    if (grade < 4 && gateMet(grade + 1)) opts.push({ kind: 'grade', cost: shopCosts[grade], gain: Infinity, parts: 0 });
    for (let i = 0; i < MODELS.length; i++) {
      if (isCrateOnlyModel(i)) continue;
      if ((MODEL_UNLOCK_GRADE[i] || 0) > grade) continue;
      let cost = carPrice(i, cars.filter((c) => c.m === i).length, cars.length) + hireFeeCurve(drivers, 0.5);
      if (cars.length >= slots) { if (slots >= MAX_SLOTS) continue; cost += slotCost(slots); }
      opts.push({ kind: 'car', m: i, cost, gain: estCarNetPerMin(i, 0, ads), parts: 0 });
    }
    for (const c of cars) {
      if (c.stage >= STAGES.length - 1) continue;
      if (parts < STAGE_PARTS_L1EQ[c.stage + 1]) continue; // parts not in hand yet: spend cash elsewhere meanwhile
      opts.push({ kind: 'stage', car: c, cost: stageCertCost(c), parts: STAGE_PARTS_L1EQ[c.stage + 1], gain: estCarNetPerMin(c.m, c.stage + 1, ads) - estCarNetPerMin(c.m, c.stage, ads) });
    }
    if (ads < UPGRADES.ads.max && cars.length) opts.push({ kind: 'ads', cost: upgradeCost('ads', ads), gain: rate() * 0.1 / (1 + 0.1 * ads), parts: 0 });
    if (!opts.length) break;
    const r = Math.max(1e-9, rate());
    const wait = (o) => Math.max(0, (o.cost - cash) / r);
    // Shop grade first when its gate is met; else best (wait + cost/gain) payback.
    opts.sort((a, b) => (a.kind === 'grade') !== (b.kind === 'grade') ? (a.kind === 'grade' ? -1 : 1) : (wait(a) + a.cost / a.gain) - (wait(b) + b.cost / b.gain));
    const o = opts[0];
    let w = wait(o);
    // Stop early at the next goal threshold reachable by waiting (deliveries/earned) so its cash lands in time.
    let goalDt = Infinity;
    for (const g of goals) {
      if (got.has(g.id)) continue;
      if (g.metric === 'deliveries' && cars.length) goalDt = Math.min(goalDt, (g.target - deliveries) / (cars.length / TRIP_MINUTES_EST));
      if (g.metric === 'earned') goalDt = Math.min(goalDt, (g.target - earned) / r);
    }
    if (goalDt > 0 && goalDt < w) { advance(goalDt + 1e-6); continue; }
    if (w > 0) advance(w);
    if (t > maxMinutes) break;
    cash -= o.cost; parts -= o.parts;
    if (o.kind === 'grade') { grade++; mark('grade' + grade, { cost: o.cost }); }
    else if (o.kind === 'car') { if (cars.length >= slots) slots++; cars.push({ m: o.m, stage: 0 }); drivers++; mark('car' + cars.length, { m: o.m, cost: o.cost, wait: w }); }
    else if (o.kind === 'stage') { o.car.stage++; mark('stage' + (o.car.stage + 1), { cost: o.cost }); }
    else if (o.kind === 'ads') { ads++; mark('ads' + ads, { cost: o.cost }); }
  }
  return { events, minutes: t, cars: cars.length, grade, rate: rate() };
}

/** First time (minutes) each milestone key happened in a simulation. */
export function curveMilestones(sim) {
  const at = {};
  for (const e of sim.events) if (!(e.k in at)) at[e.k] = e.t;
  return at;
}
