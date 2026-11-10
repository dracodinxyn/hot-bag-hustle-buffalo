/**
 * Stats panel + leaderboard snapshot. Pure functions, no networking.
 * leaderboardStats(S, now) returns EXACTLY the backend leaderboard columns:
 * total_wealth, total_cash_earned, miles_driven, drivers_count, cars_count,
 * current_rate ($/min), missions_completed.
 */
import { MODELS, STAGES } from './economy.mjs';
import { carAssetValue, estCarNetPerMin } from './progression.mjs';
import { SHOP_GRADES } from './mechanic-shop.mjs';
import { GOALS } from './goals.mjs';
import { tierForXp } from './bagel-pass.mjs';

export const LEADERBOARD_FIELDS = Object.freeze(['total_wealth', 'total_cash_earned', 'miles_driven', 'drivers_count', 'cars_count', 'current_rate', 'missions_completed']);
export const RATE_WINDOW_MIN = 15;
export const METERS_PER_MILE = 1609.344;

/** Record trip income into a rolling per-minute ledger (keeps last 60 minutes of buckets). */
export function recordIncome(S, at, amount) {
  if (!Number.isFinite(at) || !Number.isFinite(amount) || amount <= 0) return;
  S.econ ||= {};
  const L = Array.isArray(S.econ.minutes) ? S.econ.minutes : (S.econ.minutes = []);
  const m = Math.floor(at / 60000);
  const hit = L.find((b) => b[0] === m);
  if (hit) hit[1] += amount; else L.push([m, amount]);
  L.sort((a, b) => a[0] - b[0]);
  const newest = L[L.length - 1][0];
  while (L.length && L[0][0] < newest - 60) L.shift();
}

/** Actual $/min over the last RATE_WINDOW_MIN minutes, or null when there is no recent income. */
export function liveRatePerMin(S, now) {
  const L = S?.econ?.minutes;
  if (!Array.isArray(L) || !L.length || !Number.isFinite(now)) return null;
  const cur = Math.floor(now / 60000);
  let sum = 0, any = false;
  for (const [m, a] of L) if (m > cur - RATE_WINDOW_MIN && m <= cur) { sum += a; any = true; }
  return any ? sum / RATE_WINDOW_MIN : null;
}

/** Estimated $/min from cars that are currently able to work (driver assigned, status ok). */
export function estimatedRatePerMin(S, isWorking = (c) => c.status === 'ok' && !c.disabled && c.drv != null) {
  let sum = 0;
  for (const c of S?.cars || []) {
    if (!c || !isWorking(c)) continue;
    const d = (S.drivers || []).find((x) => x.id === c.drv);
    if (!d) continue;
    sum += estCarNetPerMin(c.m | 0, c.stage | 0, S.up?.ads || 0, d.cut ?? 30);
  }
  return sum;
}

export function currentRatePerMin(S, now, opts = {}) {
  const live = liveRatePerMin(S, now);
  return live != null ? live : estimatedRatePerMin(S, opts.isWorking);
}

export function fleetValue(S) {
  return (S?.cars || []).reduce((s, c) => s + carAssetValue(c), 0);
}
export function shopValue(S) {
  const g = S?.shop?.grade | 0;
  return SHOP_GRADES.filter((x) => x.grade <= g).reduce((s, x) => s + x.cost * 0.4, 0);
}

export function missionsCompleted(S) {
  const ride = new Set((S?.entertain?.completed || []).filter(Number.isInteger)).size;
  return ride + (S?.st?.questsClaimed | 0);
}

const r2 = (x) => Math.round((Number.isFinite(x) ? x : 0) * 100) / 100;

/** Full stats object for the panel. */
export function computeStats(S, now, opts = {}) {
  const cars = (S?.cars || []).filter((c) => c && c.status !== 'totaled');
  const working = cars.filter((c) => c.status === 'ok' && !c.disabled && c.drv != null);
  const live = liveRatePerMin(S, now);
  const est = estimatedRatePerMin(S, opts.isWorking);
  const rate = live != null ? live : est;
  const fv = fleetValue(S), sv = shopValue(S);
  const cash = Number.isFinite(S?.cash) ? S.cash : 0, stash = Number.isFinite(S?.stash?.amount) ? S.stash.amount : 0;
  const del = S?.st?.del | 0;
  const best = cars.reduce((b, c) => (!b || (c.m * 10 + (c.stage | 0)) > (b.m * 10 + (b.stage | 0)) ? c : b), null);
  return {
    drivers_count: (S?.drivers || []).length,
    cars_count: cars.length,
    cars_working: working.length,
    cars_in_shop: cars.filter((c) => c.status === 'servicing').length,
    miles_driven: r2((S?.st?.meters || 0) / METERS_PER_MILE),
    total_cash_earned: r2(S?.st?.earned || 0),
    current_rate: r2(rate),
    live_rate: live == null ? null : r2(live),
    estimated_rate: r2(est),
    peak_rate: r2(Math.max(S?.st?.peakRate || 0, rate)),
    cash: r2(cash),
    stash: r2(stash),
    fleet_value: r2(fv),
    shop_value: r2(sv),
    total_wealth: r2(cash + stash + fv + sv),
    deliveries: del,
    avg_pay: del ? r2((S?.st?.earned || 0) / del) : 0,
    missions_completed: missionsCompleted(S),
    ride_missions: new Set((S?.entertain?.completed || []).filter(Number.isInteger)).size,
    sidequests: S?.st?.questsClaimed | 0,
    stage_ups: S?.st?.stageUps | 0,
    goals_done: GOALS.filter((g) => S?.miles?.[g.id]).length,
    goals_total: GOALS.length,
    shop_grade: S?.shop?.grade | 0,
    market_share: r2(S?.share || 0),
    rating: r2(S?.rating || 0),
    pass_tier: tierForXp(S?.pass?.xp || 0),
    pass_xp: S?.pass?.xp || 0,
    events_seen: S?.st?.eventsSeen | 0,
    boosts_used: S?.st?.boostsUsed | 0,
    complaints: (S?.complaints || []).length,
    compliments: (S?.compliments || []).length,
    play_hours: r2((S?.st?.play || 0) / 3600),
    best_car: best ? `${MODELS[best.m]?.[0] || 'Car'} · Stage ${(best.stage | 0) + 1} (${STAGES[best.stage | 0]?.n || ''})` : 'None (a bicycle, emotionally)',
  };
}

/** Plain object with exactly the backend leaderboard fields. Integers for counts. */
export function leaderboardStats(S, now, opts = {}) {
  const s = computeStats(S, now, opts);
  return {
    total_wealth: Math.max(0, s.total_wealth),
    total_cash_earned: Math.max(0, s.total_cash_earned),
    miles_driven: Math.max(0, s.miles_driven),
    drivers_count: Math.max(0, s.drivers_count | 0),
    cars_count: Math.max(0, s.cars_count | 0),
    current_rate: Math.max(0, s.current_rate),
    missions_completed: Math.max(0, s.missions_completed | 0),
  };
}
