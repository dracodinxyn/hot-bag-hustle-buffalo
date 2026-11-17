/**
 * Score submission (POST /api/scores): validate → plausibility vs server time → write.
 *
 * Writes ONLY the live `leaderboard` row. It never touches the leaderboard
 * snapshot, so submitting can't trigger (or be slowed by) a recompute.
 */
import {
  type PlayerStats,
  STAT_COLUMNS,
  ZERO_STATS,
  checkGrowth,
  overlayStats,
  sanitizeDisplayName,
  sanitizeStats,
  validatePlayTime,
} from "./bounds.ts";
import { parseCheatedFlag, stickyCheated } from "./cheated.ts";
import { type ApiError, apiError } from "./errors.ts";
import type { Sql } from "./sql.ts";
import { toIso } from "./store.ts";

/** Minimum gap between two explicit resets ("new game") for one player. */
export const RESET_COOLDOWN_MS = 60 * 60_000;

export type StoredPlayer = PlayerStats & {
  user_id: string;
  display_name: string;
  play_time_seconds: number;
  submits_count: number;
  /** Server time of the last accepted submit / reset (ms). */
  updated_at_ms: number;
  last_reset_at_ms: number | null;
  /** Sticky: once true, stays true. The client cannot clear it. */
  cheated: boolean;
};

export interface ScoreRepo {
  /** Run fn with the player's row locked (SQL: SELECT … FOR UPDATE inside a tx). */
  withPlayer<T>(userId: string, fn: (prev: StoredPlayer | null, write: (row: StoredPlayer) => Promise<void>) => Promise<T>): Promise<T>;
}

export type SubmitBody = {
  stats?: unknown;
  play_time_seconds?: unknown;
  display_name?: unknown;
  reset?: unknown;
  /** Optional top-level flag (not a stat). true sticks; false/omitted never clears. */
  cheated?: unknown;
};

export type PublicScore = PlayerStats & {
  display_name: string;
  play_time_seconds: number;
  updated_at: string;
  cheated: boolean;
};

export type SubmitOutcome =
  | { ok: true; status: 200; body: { ok: true; reset: boolean; entry: PublicScore; credited_seconds: number } }
  | { ok: false; status: number; body: ApiError };

function toPublic(row: StoredPlayer): PublicScore {
  const out = { display_name: row.display_name, play_time_seconds: row.play_time_seconds, updated_at: toIso(new Date(row.updated_at_ms)), cheated: Boolean(row.cheated) } as PublicScore;
  for (const c of STAT_COLUMNS) out[c] = row[c];
  return out;
}

function statsOf(row: StoredPlayer): PlayerStats {
  const out = { ...ZERO_STATS };
  for (const c of STAT_COLUMNS) out[c] = row[c];
  return out;
}

function err(code: Parameters<typeof apiError>[0], extra?: Parameters<typeof apiError>[1]): SubmitOutcome {
  const e = apiError(code, extra);
  return { ok: false, status: e.status, body: e.body };
}

export async function submitScore(opts: {
  repo: ScoreRepo;
  userId: string;
  fallbackName: string;
  body: unknown;
  nowMs: number;
}): Promise<SubmitOutcome> {
  const { repo, userId, nowMs } = opts;
  if (opts.body == null || typeof opts.body !== "object" || Array.isArray(opts.body)) return err("BAD_JSON");
  const body = opts.body as SubmitBody;

  const cheatedFlag = parseCheatedFlag(body.cheated);
  if (!cheatedFlag.ok) return err("CHEATED_NOT_BOOLEAN", { field: "cheated", detail: "cheated must be a boolean" });
  const requestedCheated = cheatedFlag.requested;

  // ---- explicit reset ("new game"): the ONLY way lifetime stats can go down.
  if (body.reset === true) {
    return repo.withPlayer(userId, async (prev, write) => {
      if (prev?.last_reset_at_ms != null && nowMs - prev.last_reset_at_ms < RESET_COOLDOWN_MS) {
        return err("RESET_TOO_SOON", { retry_after_seconds: Math.ceil((RESET_COOLDOWN_MS - (nowMs - prev.last_reset_at_ms)) / 1000) });
      }
      const row: StoredPlayer = {
        ...ZERO_STATS,
        user_id: userId,
        display_name: sanitizeDisplayName(body.display_name, prev?.display_name ?? opts.fallbackName),
        play_time_seconds: 0,
        submits_count: (prev?.submits_count ?? 0) + 1,
        updated_at_ms: nowMs,
        last_reset_at_ms: nowMs,
        cheated: stickyCheated(prev?.cheated, requestedCheated),
      };
      await write(row);
      return { ok: true, status: 200, body: { ok: true, reset: true, entry: toPublic(row), credited_seconds: 0 } } as const;
    });
  }

  if (body.stats == null) return err("STATS_REQUIRED");
  const parsed = sanitizeStats(body.stats);
  if (!parsed.ok) {
    const code = /unknown stat field/.test(parsed.error)
      ? "UNKNOWN_FIELD"
      : /integer/.test(parsed.error)
        ? "NOT_AN_INTEGER"
        : /out of bounds/.test(parsed.error)
          ? "OUT_OF_BOUNDS"
          : /finite number/.test(parsed.error)
            ? "NOT_A_NUMBER"
            : "BAD_STATS";
    return err(code, { field: parsed.field, detail: parsed.error });
  }
  if (body.play_time_seconds === undefined) {
    return err("STATS_REQUIRED", { field: "play_time_seconds", detail: "play_time_seconds is required" });
  }
  const play = validatePlayTime(body.play_time_seconds);
  if (!play.ok) return err(play.code, { field: "play_time_seconds", detail: play.detail });

  return repo.withPlayer(userId, async (prev, write) => {
    const nextStats = overlayStats(prev ? statsOf(prev) : null, parsed.stats);
    const verdict = checkGrowth(
      prev ? { stats: statsOf(prev), play_time_seconds: prev.play_time_seconds, acceptedAtMs: prev.updated_at_ms } : null,
      { stats: nextStats, play_time_seconds: play.value },
      nowMs,
    );
    if (!verdict.ok) return err(verdict.code, { field: verdict.field, detail: verdict.detail });

    const row: StoredPlayer = {
      ...nextStats,
      user_id: userId,
      display_name: sanitizeDisplayName(body.display_name, prev?.display_name ?? opts.fallbackName),
      play_time_seconds: play.value,
      submits_count: (prev?.submits_count ?? 0) + 1,
      updated_at_ms: nowMs,
      last_reset_at_ms: prev?.last_reset_at_ms ?? null,
      cheated: stickyCheated(prev?.cheated, requestedCheated),
    };
    await write(row);
    return { ok: true, status: 200, body: { ok: true, reset: false, entry: toPublic(row), credited_seconds: verdict.creditedSeconds } } as const;
  });
}

// ---------------------------------------------------------------------------
// Repos
// ---------------------------------------------------------------------------

function rowToStored(row: Record<string, unknown>): StoredPlayer {
  const out = {
    user_id: String(row.user_id),
    display_name: String(row.display_name),
    play_time_seconds: Number(row.play_time_seconds ?? 0),
    submits_count: Number(row.submits_count ?? 0),
    updated_at_ms: new Date(row.updated_at as string | Date).getTime(),
    last_reset_at_ms: row.last_reset_at == null ? null : new Date(row.last_reset_at as string | Date).getTime(),
    cheated: Boolean(row.cheated),
  } as StoredPlayer;
  for (const c of STAT_COLUMNS) out[c] = Number(row[c]);
  return out;
}

export function createSqlScoreRepo(sql: Sql): ScoreRepo {
  return {
    withPlayer(userId, fn) {
      return sql.tx(async (tx) => {
        const rows = await tx.query("select * from leaderboard where user_id = $1 for update", [userId]);
        const prev = rows[0] ? rowToStored(rows[0]) : null;
        const write = async (r: StoredPlayer) => {
          await tx.query(
            `insert into leaderboard (
               user_id, display_name, total_wealth, total_cash_earned, miles_driven, drivers_count,
               cars_count, current_rate, missions_completed, play_time_seconds, submits_count,
               updated_at, last_reset_at, cheated
             ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11, to_timestamp($12 / 1000.0),
                       case when $13::double precision is null then null else to_timestamp($13::double precision / 1000.0) end,
                       $14)
             on conflict (user_id) do update set
               display_name = excluded.display_name,
               total_wealth = excluded.total_wealth,
               total_cash_earned = excluded.total_cash_earned,
               miles_driven = excluded.miles_driven,
               drivers_count = excluded.drivers_count,
               cars_count = excluded.cars_count,
               current_rate = excluded.current_rate,
               missions_completed = excluded.missions_completed,
               play_time_seconds = excluded.play_time_seconds,
               submits_count = excluded.submits_count,
               updated_at = excluded.updated_at,
               last_reset_at = excluded.last_reset_at,
               cheated = leaderboard.cheated or excluded.cheated`,
            [
              r.user_id, r.display_name, r.total_wealth, r.total_cash_earned, r.miles_driven, r.drivers_count,
              r.cars_count, r.current_rate, r.missions_completed, r.play_time_seconds, r.submits_count,
              r.updated_at_ms, r.last_reset_at_ms, r.cheated,
            ],
          );
        };
        return fn(prev, write);
      });
    },
  };
}
