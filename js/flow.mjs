/**
 * Flow layer (0.8.0 "Mom Bought You A Car"): fast start, car merging, one-tap quick actions,
 * upgrade advice. DOM-free so node --test can check every rule. game.mjs draws the UI.
 *
 * Car merge rule: two IDENTICAL cars (same model, same stage) → one car of the next model.
 *  - Sal charges a welding fee (MERGE_FEE_FRAC of the next model's list price).
 *  - The merged car keeps the best of each part, resets wear, and earns a merge star
 *    (+MERGE_STAR_PAY trip pay per star, see economy.tripGross). Stars = max(inputs) + 1.
 *  - The result model must be unlocked by the shop grade (same gate as buying it).
 *  - Big models (tier ≥ 4) spend a short weld in Sal's shop (¼ of the dealer wait).
 *  - One garage spot and one driver are freed. Resale value is capped by what you paid
 *    (car.basis), so buy → merge → sell is never a money printer.
 */
import { MODELS, MERGE_STAR_PAY, isCrateOnlyModel } from './economy.mjs';
import { modelUnlocked, MODEL_UNLOCK_GRADE, MODEL_DELIVERY_MS, UPGRADES, upgradeCost, carCostFor, garageSlots, stagePartsReady, stageCertCost } from './progression.mjs';
import { carOnSidequest, driverOnSidequest } from './quests-wallclock.mjs';
import { driverActivity } from './real-runtime.mjs';

export const FLOW_V = 1;
export const MERGE_FEE_FRAC = 0.1;
export const PART_KEYS = Object.freeze(['eng', 'tir', 'bod', 'seat']);
export const PART_MAX_TIER = 4; // L5
/** Fast start: the first deliveries are short hops next to the restaurant. */
export const ROOKIE_TRIPS = 3;
export const ROOKIE_DROP_MAX_M = 350;
/** Fast start: free "Mom's energy drink" turbo on the first hire (driving speed only, never pay). */
/** Stored as a normal ×5 turbo window (existing turbo id) that simply ends after 5 minutes. */
export const ROOKIE_TURBO = Object.freeze({ id: 'x5-1h', mult: 5, ms: 5 * 60e3 });
export const STARTER_MODEL = 0;

const live = (S) => (S?.cars || []).filter((c) => c && c.status !== 'totaled');
const basisOf = (c) => (Number.isFinite(c?.basis) && c.basis >= 0 ? c.basis : (MODELS[c?.m]?.[1] || 0));

/** A brand-new save (never played, nothing owned). Existing players are never touched. */
export function isFreshSave(S) {
  return !!S && !(S.st?.del > 0) && !(S.st?.play > 0) && !(S.cars || []).length && !(S.drivers || []).length && !S.flow;
}

/**
 * Starter kit for a brand-new save: Mom's old Hatchback (free, worth $0 at Sal's so it can't
 * be flipped for cash) — so the first real decision is "hire a driver", one tap from the phone.
 */
export function applyStarterKit(S, now, makeCar) {
  if (!isFreshSave(S)) { S.flow ||= { v: FLOW_V, starter: false }; return null; }
  const car = makeCar(STARTER_MODEL);
  car.basis = 0; car.gift = 'mom';
  S.cars.push(car);
  S.flow = { v: FLOW_V, starter: true, startedAt: now, rookieTurbo: false };
  return car;
}

/** Grant the rookie turbo once (fresh saves only), right when the first driver is hired. */
export function grantRookieTurbo(S, now) {
  if (!S.flow?.starter || S.flow.rookieTurbo || !Number.isFinite(now)) return null;
  S.econ ||= {}; if (!Array.isArray(S.econ.turbos)) S.econ.turbos = [];
  const t = { id: ROOKIE_TURBO.id, mult: ROOKIE_TURBO.mult, from: now, until: now + ROOKIE_TURBO.ms, rookie: true };
  S.econ.turbos.push(t); S.flow.rookieTurbo = true;
  return t;
}

export function isRookieTrip(S) { return (S?.st?.del || 0) < ROOKIE_TRIPS; }

// ---------------------------------------------------------------- car merging
export function mergeKey(c) { return `${c.m | 0}:${c.stage | 0}`; }
export function mergeFee(m) { const next = MODELS[(m | 0) + 1]; return next ? Math.round(next[1] * MERGE_FEE_FRAC) : Infinity; }
export function mergeWeldMs(target) { return target >= 4 ? Math.round((MODEL_DELIVERY_MS[target] || 0) / 4) : 0; }
export function mergeStarsOf(c) { return Math.max(0, (c?.ms) | 0); }

/** Is this car available to be merged right now? */
export function carMergeable(S, c) {
  if (!c || c.status !== 'ok' || c.disabled || c.pendingStage != null) return false;
  if ((c.m | 0) >= MODELS.length - 1 || isCrateOnlyModel((c.m | 0) + 1)) return false;
  if (carOnSidequest(S.quests, c.id) || (c.drv != null && driverOnSidequest(S.quests, c.drv))) return false;
  return true;
}

export function canMergeCars(S, a, b) {
  if (!a || !b) return { ok: false, error: 'Pick two cars.' };
  if (a.id === b.id) return { ok: false, error: 'A car can’t merge with itself. Sal tried. Twice.' };
  if (mergeKey(a) !== mergeKey(b)) return { ok: false, error: 'Only identical cars merge (same model, same stage).' };
  if (!carMergeable(S, a) || !carMergeable(S, b)) return { ok: false, error: 'One of those cars is busy (quest, shop, impound) or already top tier.' };
  const target = (a.m | 0) + 1;
  if (!modelUnlocked(S, target)) return { ok: false, error: `🔒 Sal can’t weld a ${MODELS[target][0]} until shop Grade ${MODEL_UNLOCK_GRADE[target]}.`, locked: true, target };
  const fee = mergeFee(a.m);
  if (!((S.cash || 0) >= fee)) return { ok: false, error: `Welding fee is $${fee.toLocaleString('en-US')}. Sal does not take IOUs. Or pierogi.`, fee, target, poor: true };
  return { ok: true, target, fee, weldMs: mergeWeldMs(target), stars: Math.max(mergeStarsOf(a), mergeStarsOf(b)) + 1 };
}

/** Preview the merge result's gross pay vs. the two inputs (for UI copy and tests). */
export function mergePreview(a, b) {
  const target = (a.m | 0) + 1, stars = Math.max(mergeStarsOf(a), mergeStarsOf(b)) + 1;
  const pay = (m, s) => (MODELS[m]?.[3] || 0) * (1 + MERGE_STAR_PAY * s);
  return { target, stars, payBefore: pay(a.m, mergeStarsOf(a)) + pay(b.m, mergeStarsOf(b)), payAfter: pay(target, stars), spotsFreed: 1 };
}

/**
 * Merge car b INTO car a. Mutates S. Caller settles runtime first and calls assign() after.
 * Returns { ok, car, removedId, freedDriverId, fee, weldMs }.
 */
export function mergeCars(S, idA, idB, now) {
  const a = S.cars.find((c) => String(c.id) === String(idA)), b = S.cars.find((c) => String(c.id) === String(idB));
  const gate = canMergeCars(S, a, b);
  if (!gate.ok) return gate;
  // Keep the better-equipped car's identity (and its driver) as the survivor.
  const score = (c) => PART_KEYS.reduce((s, k) => s + ((c.p?.[k]) | 0), 0) + mergeStarsOf(c) * 10;
  let keep = a, gone = b;
  if (score(b) > score(a)) { keep = b; gone = a; }
  S.cash -= gate.fee;
  if (S.econ) S.econ.spent = (S.econ.spent || 0) + gate.fee;
  const p = {};
  for (const k of PART_KEYS) p[k] = Math.max((keep.p?.[k]) | 0, (gone.p?.[k]) | 0);
  const freedDriverId = gone.drv ?? null;
  keep.m = gate.target; keep.p = p; keep.wear = 0; keep.ms = gate.stars;
  keep.basis = basisOf(keep) + basisOf(gone) + gate.fee;
  keep.merges = ((keep.merges) | 0) + ((gone.merges) | 0) + 1;
  keep.trip = null; keep.wp = []; keep.st = 'idle'; keep.carry = false; keep.redUntil = 0;
  if (gone.gift && !keep.gift) keep.gift = gone.gift;
  S.cars = S.cars.filter((c) => c !== gone);
  S.st ||= {};
  S.st.carMerges = (S.st.carMerges || 0) + 1;
  S.st.bestMergeStars = Math.max(S.st.bestMergeStars || 0, gate.stars);
  return { ok: true, car: keep, removedId: gone.id, freedDriverId, fee: gate.fee, weldMs: gate.weldMs, stars: gate.stars, target: gate.target, at: now };
}

/** All identical pairs available to merge right now, best (highest tier) first. */
export function mergePairs(S) {
  const groups = new Map();
  for (const c of live(S)) {
    if (!carMergeable(S, c)) continue;
    const k = mergeKey(c);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(c);
  }
  const pairs = [];
  for (const [k, cs] of groups) {
    cs.sort((x, y) => mergeStarsOf(y) - mergeStarsOf(x) || x.id - y.id);
    for (let i = 0; i + 1 < cs.length; i += 2) pairs.push({ key: k, a: cs[i], b: cs[i + 1], m: cs[i].m | 0, stage: cs[i].stage | 0 });
  }
  pairs.sort((x, y) => y.m - x.m || y.stage - x.stage);
  return pairs;
}

/** Pairs that pass every gate (unlock + fee). */
export function readyMergePairs(S) { return mergePairs(S).filter((p) => canMergeCars(S, p.a, p.b).ok); }

// ---------------------------------------------------------------- parts
/** One-tap "merge every matching part pair" (same rule as tap-tap merge: same type + level, max L5). */
export function autoMergeParts(S) {
  let merged = 0, best = S.best || 0;
  const made = [];
  for (let changed = true, guard = 0; changed && guard < 100; guard++) {
    changed = false;
    for (let i = 0; i < S.inv.length; i++) {
      const a = S.inv[i];
      if (!a || a.t >= PART_MAX_TIER) continue;
      const j = S.inv.findIndex((b, idx) => idx > i && b && b.k === a.k && b.t === a.t);
      if (j < 0) continue;
      S.inv[i] = { k: a.k, t: a.t + 1 }; S.inv[j] = null;
      best = Math.max(best, a.t + 1); merged++; made.push(S.inv[i]); changed = true;
    }
  }
  S.best = best;
  return { merged, made };
}
export function partPairsCount(S) {
  const seen = new Map(); let n = 0;
  for (const p of S.inv || []) { if (!p || p.t >= PART_MAX_TIER) continue; const k = p.k + p.t; seen.set(k, (seen.get(k) || 0) + 1); }
  for (const v of seen.values()) n += Math.floor(v / 2);
  return n;
}

// ---------------------------------------------------------------- upgrades
const PICKUP_BASE_S = 20, TRIP_SIM_S = 300; // matches game pickup wait + progression TRIP_SIM_MINUTES_EST
/** Plain-language now → next effect, cost and an honest payback estimate (null when not cash-based). */
export function upgradeInfo(S, key, ratePerMin = 0) {
  const u = UPGRADES[key]; if (!u) return null;
  const level = (S.up?.[key]) | 0, max = u.max, cost = upgradeCost(key, level), maxed = level >= max;
  let now = '', next = '', gain = 0;
  if (key === 'ads') { now = `+${level * 10}% trip pay`; next = `+${(level + 1) * 10}% trip pay`; gain = 0.1 / (1 + 0.1 * level); }
  else if (key === 'load') { const w = (l) => PICKUP_BASE_S * Math.pow(0.88, l); now = `${w(level).toFixed(1)}s pickup wait`; next = `${w(level + 1).toFixed(1)}s pickup wait`; gain = (w(level) - w(level + 1)) / TRIP_SIM_S; }
  else if (key === 'scav') { now = `quest parts luck ${level}`; next = `luck ${level + 1} (better sidequest part levels)`; }
  else if (key === 'hire') { now = `applicant quality +${level * 7}%`; next = `+${(level + 1) * 7}% (safer, cheaper-cut drivers)`; }
  else if (key === 'mgr') { now = `${level} dispatcher${level === 1 ? '' : 's'}`; next = `${level + 1} (auto-handles small disputes)`; }
  const paybackMin = gain > 0 && ratePerMin > 0 && Number.isFinite(cost) ? cost / (ratePerMin * gain) : null;
  return { key, name: u.n, desc: u.d, level, max, cost, maxed, now, next, paybackMin, affordable: !maxed && (S.cash || 0) >= cost };
}
/** Best cash upgrade to suggest: affordable with the shortest payback; else the cheapest one. */
export function bestUpgrade(S, ratePerMin = 0) {
  const all = Object.keys(UPGRADES).map((k) => upgradeInfo(S, k, ratePerMin)).filter((x) => x && !x.maxed);
  const paying = all.filter((x) => x.paybackMin != null).sort((a, b) => a.paybackMin - b.paybackMin);
  const pool = paying.length ? paying : all.sort((a, b) => a.cost - b.cost);
  return pool.find((x) => x.affordable) || pool.sort((a, b) => a.cost - b.cost)[0] || null;
}

// ---------------------------------------------------------------- hiring
export function onShift(d, now) { try { return !!driverActivity(d, now).canWork; } catch { return false; } }
/** Cheapest applicant who can start RIGHT NOW (on shift); falls back to cheapest affordable. */
export function pickHire(S, now) {
  const vouch = (S.tokens?.hireVouchers || 0) > 0;
  const ok = (S.apps || []).filter((a) => vouch || (S.cash || 0) >= a.fee);
  const on = ok.filter((a) => onShift(a, now)).sort((x, y) => x.fee - y.fee);
  return on[0] || ok.sort((x, y) => x.fee - y.fee)[0] || null;
}
export function carsWithoutDriver(S) { return live(S).filter((c) => c.status === 'ok' && !c.disabled && !c.drv && !carOnSidequest(S.quests, c.id)); }
export function benchedDrivers(S) { const busy = new Set(live(S).map((c) => c.drv).filter((x) => x != null)); return (S.drivers || []).filter((d) => !busy.has(d.id)); }

// ---------------------------------------------------------------- quick actions
/**
 * Up to `max` one-tap actions for the main screen, most useful first.
 * ctx: { now, ratePerMin, cheapestModel?: index }
 */
export function quickActions(S, ctx = {}, max = 3) {
  const now = ctx.now ?? Date.now(), rate = ctx.ratePerMin || 0, out = [];
  const cash = S.cash || 0;
  const needDriver = carsWithoutDriver(S).length;
  if (needDriver) {
    const a = pickHire(S, now);
    out.push({ kind: 'hire', prio: 90, icon: '🧑', label: a ? `Hire ${a.name.split(' ')[0]}` : 'Hire driver', sub: a ? ((S.tokens?.hireVouchers || 0) > 0 ? 'FREE voucher' : '$' + a.fee.toLocaleString('en-US')) + (onShift(a, now) ? ' · on shift' : ' · off shift') : 'need cash', enabled: !!a });
  }
  const pairs = mergePairs(S);
  if (pairs.length) {
    const p = pairs.find((x) => canMergeCars(S, x.a, x.b).ok) || pairs[0];
    const g = canMergeCars(S, p.a, p.b);
    if (!g.locked) out.push({ kind: 'merge', prio: g.ok ? 80 : 30, icon: '🔀', label: `Merge 2 ${MODELS[p.m][0]}`, sub: `→ ${MODELS[p.m + 1][0]} · $${mergeFee(p.m).toLocaleString('en-US')}`, arg: `${p.a.id}:${p.b.id}`, enabled: g.ok });
  }
  const stageCar = live(S).find((c) => c.status === 'ok' && !c.disabled && stagePartsReady(c) && cash >= stageCertCost(c) && !carOnSidequest(S.quests, c.id));
  if (stageCar) out.push({ kind: 'stage', prio: 70, icon: '⭐', label: 'Stage-up', sub: '$' + stageCertCost(stageCar).toLocaleString('en-US'), arg: stageCar.id, enabled: true });
  const slots = garageSlots(S), full = live(S).length >= slots;
  const m = ctx.cheapestModel ?? 0;
  const carCost = carCostFor(S, m);
  if (!full) out.push({ kind: 'buy', prio: cash >= carCost ? 60 : 20, icon: '🚗', label: `Buy ${MODELS[m][0]}`, sub: '$' + carCost.toLocaleString('en-US'), arg: m, enabled: cash >= carCost });
  const up = bestUpgrade(S, rate);
  if (up) out.push({ kind: 'upgrade', prio: up.affordable ? 50 : 15, icon: '⬆️', label: `${up.name} L${up.level + 1}`, sub: '$' + up.cost.toLocaleString('en-US'), arg: up.key, enabled: up.affordable });
  if (full) out.push({ kind: 'slot', prio: 40, icon: '🅿️', label: 'Pave a spot', sub: 'lot full', enabled: true });
  out.sort((a, b) => (b.enabled - a.enabled) || b.prio - a.prio);
  return out.slice(0, max);
}

/**
 * Fast start: a drop-off node reachable by road a short hop from `fromNode` (crow distance
 * minD..maxD). Bounded BFS over the road graph, so it always finds a connected node quickly.
 */
export function nearbyDropNode(MAP, ADJ, fromNode, { minD = 80, maxD = ROOKIE_DROP_MAX_M, rnd = Math.random, limit = 4000, ok = null } = {}) {
  const o = MAP.nodes[fromNode]; if (!o) return null;
  const seen = new Set([fromNode]), q = [fromNode], cand = [];
  for (let h = 0; h < q.length && seen.size < limit; h++) {
    for (const { to } of ADJ[q[h]] || []) {
      if (seen.has(to)) continue;
      seen.add(to);
      const n = MAP.nodes[to], d = Math.hypot(n.x - o.x, n.y - o.y);
      if (d > maxD * 1.6) continue; // don't wander off
      q.push(to);
      if (d >= minD && d <= maxD && (!ok || ok(to))) cand.push(to);
    }
  }
  return cand.length ? cand[Math.floor(rnd() * cand.length) % cand.length] : null;
}
