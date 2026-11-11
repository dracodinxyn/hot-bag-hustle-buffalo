/**
 * Server-side sanity bounds and merge rules for client-submitted stats.
 * Never persist a raw client payload without running it through these helpers.
 */

export const STAT_COLUMNS = [
  "total_wealth",
  "total_cash_earned",
  "miles_driven",
  "drivers_count",
  "cars_count",
  "current_rate",
  "missions_completed",
] as const;

export type StatColumn = (typeof STAT_COLUMNS)[number];

export const DEFAULT_SORT: StatColumn = "total_wealth";

/** Lifetime totals may only stay the same or go up. Snapshot stats may move either way. */
export const LIFETIME_COLUMNS = [
  "total_cash_earned",
  "miles_driven",
  "missions_completed",
] as const;

export type LifetimeColumn = (typeof LIFETIME_COLUMNS)[number];

export const INTEGER_COLUMNS = ["drivers_count", "cars_count", "missions_completed"] as const;

export const STAT_BOUNDS: Record<StatColumn, { min: number; max: number }> = {
  total_wealth: { min: 0, max: 1e15 },
  total_cash_earned: { min: 0, max: 1e15 },
  miles_driven: { min: 0, max: 1e9 },
  drivers_count: { min: 0, max: 10_000 },
  cars_count: { min: 0, max: 10_000 },
  current_rate: { min: 0, max: 1e12 },
  missions_completed: { min: 0, max: 1_000_000 },
};

export type PlayerStats = {
  total_wealth: number;
  total_cash_earned: number;
  miles_driven: number;
  drivers_count: number;
  cars_count: number;
  current_rate: number;
  missions_completed: number;
};

export const ZERO_STATS: PlayerStats = {
  total_wealth: 0,
  total_cash_earned: 0,
  miles_driven: 0,
  drivers_count: 0,
  cars_count: 0,
  current_rate: 0,
  missions_completed: 0,
};

export type SanitizeOk = { ok: true; stats: Partial<PlayerStats> };
export type SanitizeErr = { ok: false; error: string; field?: string };
export type SanitizeResult = SanitizeOk | SanitizeErr;

const STAT_COLUMN_SET = new Set<string>(STAT_COLUMNS);
const INTEGER_SET = new Set<string>(INTEGER_COLUMNS);

export function isStatColumn(value: unknown): value is StatColumn {
  return typeof value === "string" && STAT_COLUMN_SET.has(value);
}

/** Allowlist only — never interpolate an unsanitized sort string into SQL. */
export function resolveSort(input: unknown): StatColumn {
  return isStatColumn(input) ? input : DEFAULT_SORT;
}

/** Clamp a requested page size to 1..max (default 50, max 100). */
export function resolveLimit(input: unknown, fallback = 50, max = 100): number {
  const n = typeof input === "number" ? input : typeof input === "string" ? Number(input) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.max(1, Math.min(max, Math.floor(n)));
}

export function sanitizeDisplayName(raw: unknown, fallback: string): string {
  const source = typeof raw === "string" && raw.trim() ? raw : fallback;
  const cleaned = source.replace(/[\p{Cc}\p{Cf}]/gu, "").replace(/\s+/g, " ").trim();
  if (!cleaned) return "Driver";
  return cleaned.slice(0, 32);
}

/**
 * Strict validation: unknown keys are rejected, types are not coerced, numbers
 * must be finite and inside STAT_BOUNDS. Partial payloads are allowed.
 */
export function sanitizeStats(input: unknown): SanitizeResult {
  if (input == null || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, error: "stats must be an object" };
  }
  const raw = input as Record<string, unknown>;
  const keys = Object.keys(raw);
  if (keys.length === 0) return { ok: true, stats: {} };

  for (const key of keys) {
    if (!STAT_COLUMN_SET.has(key)) {
      return { ok: false, error: `unknown stat field: ${key}`, field: key };
    }
  }

  const stats: Partial<PlayerStats> = {};
  for (const key of STAT_COLUMNS) {
    if (!Object.prototype.hasOwnProperty.call(raw, key)) continue;
    const value = raw[key];
    if (typeof value !== "number" || !Number.isFinite(value)) {
      return { ok: false, error: `${key} must be a finite number`, field: key };
    }
    if (INTEGER_SET.has(key) && !Number.isInteger(value)) {
      return { ok: false, error: `${key} must be an integer`, field: key };
    }
    const { min, max } = STAT_BOUNDS[key];
    if (value < min || value > max) {
      return { ok: false, error: `${key} is out of bounds (${min}..${max})`, field: key };
    }
    stats[key] = value;
  }
  return { ok: true, stats };
}

export function isLifetimeColumn(column: StatColumn): column is LifetimeColumn {
  return (LIFETIME_COLUMNS as readonly string[]).includes(column);
}

/**
 * Merge a validated partial update onto an existing (or empty) row.
 * Lifetime columns keep the max of old and new so a worse local save cannot
 * rewind progress; snapshot columns take the latest value.
 */
export function mergeStats(existing: PlayerStats | null, incoming: Partial<PlayerStats>): PlayerStats {
  const base: PlayerStats = existing ? { ...existing } : { ...ZERO_STATS };
  const next: PlayerStats = { ...base };
  for (const column of STAT_COLUMNS) {
    const value = incoming[column];
    if (value == null) continue;
    next[column] = isLifetimeColumn(column) ? Math.max(base[column], value) : value;
  }
  return next;
}

export type RankableRow = PlayerStats & {
  user_id: string;
  updated_at: Date | string;
};

/**
 * Rank rows for a sort column. Higher is better. Ties break by earlier
 * updated_at (first to reach the score), then user_id for stability.
 * Returns a new array; rank is 1-based.
 */
export function rankRows<T extends RankableRow>(rows: readonly T[], sortBy: StatColumn): Array<T & { rank: number }> {
  const sorted = [...rows].sort((a, b) => compareRows(a, b, sortBy));
  return sorted.map((row, i) => ({ ...row, rank: i + 1 }));
}

export function compareRows(a: RankableRow, b: RankableRow, sortBy: StatColumn): number {
  const scoreDiff = b[sortBy] - a[sortBy];
  if (scoreDiff !== 0) return scoreDiff;
  const aTime = toTime(a.updated_at);
  const bTime = toTime(b.updated_at);
  if (aTime !== bTime) return aTime - bTime;
  return a.user_id < b.user_id ? -1 : a.user_id > b.user_id ? 1 : 0;
}

export function findRank<T extends RankableRow>(rows: readonly T[], userId: string, sortBy: StatColumn): number | null {
  const ranked = rankRows(rows, sortBy);
  return ranked.find((row) => row.user_id === userId)?.rank ?? null;
}

function toTime(value: Date | string): number {
  if (value instanceof Date) return value.getTime();
  const t = Date.parse(value);
  return Number.isFinite(t) ? t : 0;
}

// ---------------------------------------------------------------------------
// Short sort aliases for GET /api/leaderboard?sort=… (wealth|drivers|cars|
// miles|cash|rate|missions). Full column names keep working.
// ---------------------------------------------------------------------------

export const SORT_ALIASES: Record<string, StatColumn> = {
  wealth: "total_wealth",
  drivers: "drivers_count",
  cars: "cars_count",
  miles: "miles_driven",
  cash: "total_cash_earned",
  rate: "current_rate",
  missions: "missions_completed",
};

/** Alias-aware sort resolution. Unknown values fall back to DEFAULT_SORT. */
export function resolveSortParam(input: unknown): StatColumn {
  if (typeof input === "string") {
    const key = input.trim().toLowerCase();
    if (Object.prototype.hasOwnProperty.call(SORT_ALIASES, key)) return SORT_ALIASES[key]!;
    return resolveSort(key);
  }
  return DEFAULT_SORT;
}

// ---------------------------------------------------------------------------
// Submission plausibility (POST /api/scores). Runs on top of sanitizeStats.
//
// Elapsed time is always measured with the SERVER clock between this submit
// and the last accepted one (leaderboard.updated_at). Client-reported play
// time is only trusted to be monotonic and to not outrun real time.
// Every rule has generous headroom: a false reject just means "try again in a
// bit" (nothing is written), while a false accept is permanent.
// ---------------------------------------------------------------------------

export const PLAY_TIME_MAX_SECONDS = 10 * 365 * 24 * 3600;

export const GROWTH_RULES = {
  /** Offline / tab-closed time we'll credit between two submits. */
  maxCreditedSeconds: 7 * 24 * 3600,
  /** First submit ever: no server baseline, so credit client play time up to this. */
  firstSubmitMaxSeconds: 30 * 24 * 3600,
  /** Multiplier on (best rate seen in the window × seconds). */
  rateHeadroom: 2,
  /** Lump-sum slack for milestone bonuses, buyouts, etc. */
  bonusSlackFloor: 1_000,
  bonusSlackPerSecond: 2_500,
  bonusSlackMax: 2_000_000,
  /** Per-vehicle income ceiling (Hypercar is ~$700/s in the current economy). */
  maxRatePerVehicle: 2_500,
  /** Fleet (drivers + cars) growth. */
  fleetSlack: 5,
  minSecondsPerVehicle: 3,
  /** Wealth can't exceed what you ever earned (plus start cash), with headroom for asset value. */
  wealthOverEarnedFactor: 1.5,
  startingCashSlack: 1_000,
  /** Miles per vehicle-hour. */
  maxMph: 150,
  milesSlack: 10,
  /** Missions per vehicle. */
  minSecondsPerMission: 4,
  missionSlack: 5,
  /** Client play time may run this much faster than the server clock. */
  playTimeHeadroom: 1.1,
  playTimeSlackSeconds: 120,
} as const;

export type SubmissionSnapshot = {
  stats: PlayerStats;
  play_time_seconds: number;
};

export type PreviousSubmission = SubmissionSnapshot & {
  /** Server time (ms) the previous submission was accepted. */
  acceptedAtMs: number;
};

export type GrowthCode = "STAT_WENT_BACKWARDS" | "GROWTH_TOO_FAST" | "IMPOSSIBLE_STATS" | "OUT_OF_BOUNDS" | "NOT_A_NUMBER";

export type GrowthResult =
  | { ok: true; creditedSeconds: number }
  | { ok: false; code: GrowthCode; field: string; detail: string };

/** Fields that may never decrease between accepted submissions (outside an explicit reset). */
export const MONOTONIC_FIELDS = [...LIFETIME_COLUMNS, "play_time_seconds"] as const;

export function validatePlayTime(input: unknown): { ok: true; value: number } | { ok: false; code: "NOT_A_NUMBER" | "OUT_OF_BOUNDS"; detail: string } {
  if (typeof input !== "number" || !Number.isFinite(input)) {
    return { ok: false, code: "NOT_A_NUMBER", detail: "play_time_seconds must be a finite number" };
  }
  if (input < 0 || input > PLAY_TIME_MAX_SECONDS) {
    return { ok: false, code: "OUT_OF_BOUNDS", detail: `play_time_seconds is out of bounds (0..${PLAY_TIME_MAX_SECONDS})` };
  }
  return { ok: true, value: input };
}

/** Overlay a validated partial update on the previous row WITHOUT max-merging, so drops are visible. */
export function overlayStats(prev: PlayerStats | null, incoming: Partial<PlayerStats>): PlayerStats {
  const next: PlayerStats = prev ? { ...prev } : { ...ZERO_STATS };
  for (const column of STAT_COLUMNS) {
    const value = incoming[column];
    if (value != null) next[column] = value;
  }
  return next;
}

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2));

/**
 * Decide whether `next` is a plausible successor of `prev` given server time.
 * Pure function — easy to unit test and to tune via GROWTH_RULES.
 */
export function checkGrowth(
  prev: PreviousSubmission | null,
  next: SubmissionSnapshot,
  nowMs: number,
  rules: typeof GROWTH_RULES = GROWTH_RULES,
): GrowthResult {
  const p: SubmissionSnapshot = prev ?? { stats: { ...ZERO_STATS }, play_time_seconds: 0 };
  const s = next.stats;

  // 1) Monotonic lifetime counters.
  for (const field of LIFETIME_COLUMNS) {
    if (s[field] < p.stats[field]) {
      return { ok: false, code: "STAT_WENT_BACKWARDS", field, detail: `${field} dropped from ${fmt(p.stats[field])} to ${fmt(s[field])}` };
    }
  }
  if (next.play_time_seconds < p.play_time_seconds) {
    return {
      ok: false,
      code: "STAT_WENT_BACKWARDS",
      field: "play_time_seconds",
      detail: `play_time_seconds dropped from ${fmt(p.play_time_seconds)} to ${fmt(next.play_time_seconds)}`,
    };
  }

  // 2) Elapsed time we are willing to credit.
  let credited: number;
  if (prev) {
    const elapsed = Math.max(0, (nowMs - prev.acceptedAtMs) / 1000);
    credited = Math.min(elapsed, rules.maxCreditedSeconds);
    const playGain = next.play_time_seconds - p.play_time_seconds;
    const playMax = elapsed * rules.playTimeHeadroom + rules.playTimeSlackSeconds;
    if (playGain > playMax) {
      return { ok: false, code: "GROWTH_TOO_FAST", field: "play_time_seconds", detail: `+${fmt(playGain)}s of play in ${fmt(elapsed)}s of real time` };
    }
  } else {
    credited = Math.min(next.play_time_seconds, rules.firstSubmitMaxSeconds);
  }

  // 3) Static invariants on the new row.
  const fleetPrev = p.stats.drivers_count + p.stats.cars_count;
  const fleetNext = s.drivers_count + s.cars_count;
  const rateCap = rules.maxRatePerVehicle * Math.max(1, fleetNext);
  if (s.current_rate > rateCap) {
    return { ok: false, code: "IMPOSSIBLE_STATS", field: "current_rate", detail: `current_rate ${fmt(s.current_rate)} > ${fmt(rateCap)} for a fleet of ${fleetNext}` };
  }
  const wealthCap = s.total_cash_earned * rules.wealthOverEarnedFactor + rules.startingCashSlack;
  if (s.total_wealth > wealthCap) {
    return { ok: false, code: "IMPOSSIBLE_STATS", field: "total_wealth", detail: `total_wealth ${fmt(s.total_wealth)} > ${fmt(wealthCap)} allowed by lifetime earnings` };
  }

  // 4) Growth vs credited time.
  const fleetGain = fleetNext - fleetPrev;
  const fleetMax = rules.fleetSlack + credited / rules.minSecondsPerVehicle;
  if (fleetGain > fleetMax) {
    return { ok: false, code: "GROWTH_TOO_FAST", field: "drivers_count", detail: `fleet +${fleetGain} in ${fmt(credited)}s; max +${fmt(fleetMax)}` };
  }

  const bestRate = Math.max(p.stats.current_rate, s.current_rate);
  const bonus = Math.min(rules.bonusSlackMax, rules.bonusSlackFloor + rules.bonusSlackPerSecond * credited);
  const cashMax = bestRate * credited * rules.rateHeadroom + bonus;
  const cashGain = s.total_cash_earned - p.stats.total_cash_earned;
  if (cashGain > cashMax) {
    return { ok: false, code: "GROWTH_TOO_FAST", field: "total_cash_earned", detail: `+${fmt(cashGain)} cash in ${fmt(credited)}s; max +${fmt(cashMax)}` };
  }
  const wealthGain = s.total_wealth - p.stats.total_wealth;
  if (wealthGain > cashMax) {
    return { ok: false, code: "GROWTH_TOO_FAST", field: "total_wealth", detail: `+${fmt(wealthGain)} wealth in ${fmt(credited)}s; max +${fmt(cashMax)}` };
  }

  const fleetForWindow = Math.max(1, fleetPrev, fleetNext);
  const milesMax = fleetForWindow * rules.maxMph * (credited / 3600) * rules.rateHeadroom + rules.milesSlack;
  const milesGain = s.miles_driven - p.stats.miles_driven;
  if (milesGain > milesMax) {
    return { ok: false, code: "GROWTH_TOO_FAST", field: "miles_driven", detail: `+${fmt(milesGain)} mi in ${fmt(credited)}s; max +${fmt(milesMax)}` };
  }

  const missionsMax = (fleetForWindow * credited) / rules.minSecondsPerMission + rules.missionSlack;
  const missionsGain = s.missions_completed - p.stats.missions_completed;
  if (missionsGain > missionsMax) {
    return { ok: false, code: "GROWTH_TOO_FAST", field: "missions_completed", detail: `+${missionsGain} missions in ${fmt(credited)}s; max +${fmt(missionsMax)}` };
  }

  return { ok: true, creditedSeconds: credited };
}
