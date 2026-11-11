import { foodProfitMultiplier } from './bills-event.mjs';
/**
 * GAME TUNING economy — fictional numbers anchored roughly to Buffalo/NY context.
 * Not real business P&L. Citations live in hbh-team/economy-benchmarks.md.
 *
 * Anchors (FACT): NY remainder min wage $16/hr (2026); speeding ticket bands;
 * Buffalo impound tow ~$150 + storage. Vehicle prices are GAME TUNING in used-car-ish bands.
 */
export const ECONOMY_V = 3; // hbh save economy version
export const OLD_ECONOMY_V = 2; // pre-scale hbh2

/** Multiply legacy v2 wealth into v3 once. */
export const LEGACY_CASH_SCALE = 55;

export const MODELS = [
  // name, buyCost, speed m/s-ish (game units), payPerTrip, color, length
  // R7 steep curve: price grows ~2.4–5× per tier while pay grows ~1.4–1.6× → payback time balloons.
  ['Hatchback', 1000, 18, 75, '#4a9ccf', 20],
  ['Sedan', 3000, 20, 95, '#2fbf71', 22],
  ['Minivan', 9000, 17, 120, '#e8c030', 24],
  ['Muscle Car', 40000, 26, 160, '#9a6cff', 24],
  ['Sport Coupe', 180000, 30, 220, '#ff3d3d', 26],
  ['Executive', 850000, 28, 310, '#ffffff', 28],
  ['Stretch Limo (hot tub, cold)', 4200000, 26, 440, '#1d1d1d', 34],
  ['Armored Wing Truck', 21000000, 24, 630, '#ff7a1a', 36],
  ['Teslo Roadstar', 0, 38, 280, '#e10600', 22], // crate-only; do not insert mid-list (save model indices)
];

export const CRATE_ONLY_MODELS = Object.freeze(new Set([8]));
export function isCrateOnlyModel(i) { return CRATE_ONLY_MODELS.has(i | 0); }


export const STAGES = [
  { n: 'Food delivery', m: 1, ic: '🛍️' },
  { n: 'People rides', m: 2.5, ic: '🧍' },
  { n: 'VIP chaos cart', m: 4, ic: '🎩' },
  { n: 'Executive circus', m: 6.5, ic: '🕴️' },
  { n: 'Legendary rustbucket', m: 10, ic: '🏆' },
];

export const START_CASH = 5000; // R7: two hatchbacks + two hires on minute one, a little buffer
/** 0.8.0 car merging: each merge star adds this much trip pay (see flow.mjs). Unmerged cars have 0 stars. */
export const MERGE_STAR_PAY = 0.25;
export const FUEL_PER_KM = 0.17; // GAME TUNING ≈ $4.32/gal @ ~25mpg illustration
export const MAINT_PER_TRIP = 0.85; // GAME TUNING wear
export const TICKET_FINE = { warn: 0, ticket: 120, alley: 180 }; // GAME TUNING in $45–300 band
export const IMPOUND_FEE = 150; // tow-ish
export const IMPOUND_STORAGE_PER_DAY = 50;
export const TOTALED_SALVAGE_FRAC = 0.12;

/** Driver hire fee — scales with roster; keeps wages meaningful vs $16/hr floor. */
export function hireFee(driverCount, quality01) {
  // R7: gentler per-head growth (1.18×) so a 40-car endgame is expensive, not impossible.
  return Math.floor(150 * Math.pow(1.18, driverCount) * (0.7 + quality01));
}

/** Trip gross before driver cut / fuel / maint. */
export function tripGross(car, stageMul, adsLevel) {
  return MODELS[car.m][3] * (1 + MERGE_STAR_PAY * Math.max(0, (car.ms) | 0)) * stageMul * (1 + 0.12 * (car.p?.seat || 0)) * (1 + 0.1 * adsLevel);
}

export function tripNet(car, driver, stageMul, adsLevel, tripKm, opts = {}) {
  const gross = tripGross(car, stageMul, adsLevel);
  const cut = driver ? driver.cut / 100 : 0;
  const fuel = FUEL_PER_KM * Math.max(0.4, tripKm || 1);
  const maint = MAINT_PER_TRIP * (1 + 0.15 * (car.m || 0)) * (opts.maintCostFactor ?? 1);
  return Math.max(1, gross * (1 - cut) - fuel - maint);
}

/** Fleet earning rate $/s for eligible (active, not quest/impound/totaled) cars — used by stash. */
export function fleetRatePerSec(cars, drivers, opts = {}) {
  const { isCarEarning } = opts;
  let sum = 0;
  for (const c of cars) {
    if (isCarEarning && !isCarEarning(c)) continue;
    if (!c.drv) continue;
    if (c.status === 'impounded' || c.status === 'totaled' || c.disabled) continue;
    const d = drivers.find((x) => x.id === c.drv);
    if (!d) continue;
    const stageMul = STAGES[c.stage || 0]?.m || 1;
    // Assume ~1 trip / 90s at base for rate estimate
    const net = tripNet(c, d, stageMul, opts.ads || 0, 2.5);
    sum += net * foodProfitMultiplier(c, opts.billsActive === true) / 90;
  }
  return sum;
}
