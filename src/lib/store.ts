import {
  type PlayerStats,
  type StatColumn,
  DEFAULT_SORT,
  mergeStats,
  resolveLimit,
  resolveSort,
  sanitizeDisplayName,
  sanitizeStats,
} from "./bounds.ts";
import type { Sql } from "./sql.ts";

export type LeaderboardEntry = PlayerStats & {
  user_id: string;
  display_name: string;
  updated_at: string;
  rank?: number;
};

export type UpsertInput = {
  userId: string;
  displayName: string;
  stats: unknown;
};

export type UpsertResult =
  | { ok: true; entry: LeaderboardEntry }
  | { ok: false; error: string; field?: string; status: number };

export type ListResult = {
  sort: StatColumn;
  limit: number;
  total_players: number;
  entries: LeaderboardEntry[];
  me: LeaderboardEntry | null;
};

export interface LeaderboardStore {
  upsert(input: UpsertInput): Promise<UpsertResult>;
  list(opts: { sort?: unknown; limit?: unknown; userId?: string | null }): Promise<ListResult>;
  getByUserId(userId: string): Promise<LeaderboardEntry | null>;
}

export function toIso(value: Date | string): string {
  if (value instanceof Date) return value.toISOString();
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? new Date(0).toISOString() : d.toISOString();
}

export function rowToEntry(row: Record<string, unknown>, rank?: number): LeaderboardEntry {
  const entry: LeaderboardEntry = {
    user_id: String(row.user_id),
    display_name: String(row.display_name),
    total_wealth: Number(row.total_wealth),
    total_cash_earned: Number(row.total_cash_earned),
    miles_driven: Number(row.miles_driven),
    drivers_count: Number(row.drivers_count),
    cars_count: Number(row.cars_count),
    current_rate: Number(row.current_rate),
    missions_completed: Number(row.missions_completed),
    updated_at: toIso(row.updated_at as Date | string),
  };
  if (rank != null) entry.rank = rank;
  return entry;
}

/**
 * Shared upsert/list logic. Stores only implement get/put/listAll (memory)
 * or raw SQL (postgres). This keeps ranking + bounds in one place.
 */
export async function applyUpsert(
  current: LeaderboardEntry | null,
  input: UpsertInput,
  write: (entry: Omit<LeaderboardEntry, "rank">) => Promise<LeaderboardEntry>,
): Promise<UpsertResult> {
  const parsed = sanitizeStats(input.stats);
  if (!parsed.ok) return { ok: false, error: parsed.error, field: parsed.field, status: 400 };

  const existingStats = current
    ? {
        total_wealth: current.total_wealth,
        total_cash_earned: current.total_cash_earned,
        miles_driven: current.miles_driven,
        drivers_count: current.drivers_count,
        cars_count: current.cars_count,
        current_rate: current.current_rate,
        missions_completed: current.missions_completed,
      }
    : null;

  const merged = mergeStats(existingStats, parsed.stats);
  const display_name = sanitizeDisplayName(input.displayName, current?.display_name ?? "Driver");
  const saved = await write({
    user_id: input.userId,
    display_name,
    ...merged,
    updated_at: new Date().toISOString(),
  });
  return { ok: true, entry: saved };
}

export function buildList(
  rows: LeaderboardEntry[],
  opts: { sort?: unknown; limit?: unknown; userId?: string | null },
): ListResult {
  const sort = resolveSort(opts.sort ?? DEFAULT_SORT);
  const limit = resolveLimit(opts.limit);
  const ranked = [...rows].sort((a, b) => {
    const score = b[sort] - a[sort];
    if (score !== 0) return score;
    const ta = Date.parse(a.updated_at) || 0;
    const tb = Date.parse(b.updated_at) || 0;
    if (ta !== tb) return ta - tb;
    return a.user_id < b.user_id ? -1 : a.user_id > b.user_id ? 1 : 0;
  }).map((row, i) => ({ ...row, rank: i + 1 }));

  const entries = ranked.slice(0, limit);
  const me = opts.userId ? ranked.find((row) => row.user_id === opts.userId) ?? null : null;
  return { sort, limit, total_players: ranked.length, entries, me };
}

/** Parameterized-SQL store used by Neon in production and PGlite in tests. */
export function createSqlLeaderboardStore(sql: Sql): LeaderboardStore {
  const getByUserId = async (userId: string): Promise<LeaderboardEntry | null> => {
    const rows = await sql.query("select * from leaderboard where user_id = $1", [userId]);
    return rows[0] ? rowToEntry(rows[0]) : null;
  };

  return {
    getByUserId,
    async upsert(input) {
      return sql.tx(async (tx) => {
        const existingRows = await tx.query(
          "select * from leaderboard where user_id = $1 for update",
          [input.userId],
        );
        const current = existingRows[0] ? rowToEntry(existingRows[0]) : null;
        return applyUpsert(current, input, async (entry) => {
          const rows = await tx.query(
            `insert into leaderboard (
                user_id, display_name, total_wealth, total_cash_earned, miles_driven,
                drivers_count, cars_count, current_rate, missions_completed, updated_at
              ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9, now())
              on conflict (user_id) do update set
                display_name = excluded.display_name,
                total_wealth = excluded.total_wealth,
                total_cash_earned = excluded.total_cash_earned,
                miles_driven = excluded.miles_driven,
                drivers_count = excluded.drivers_count,
                cars_count = excluded.cars_count,
                current_rate = excluded.current_rate,
                missions_completed = excluded.missions_completed,
                updated_at = now()
              returning *`,
            [
              entry.user_id,
              entry.display_name,
              entry.total_wealth,
              entry.total_cash_earned,
              entry.miles_driven,
              entry.drivers_count,
              entry.cars_count,
              entry.current_rate,
              entry.missions_completed,
            ],
          );
          return rowToEntry(rows[0]!);
        });
      });
    },
    async list(opts) {
      const sort = resolveSort(opts.sort);
      // sort is allowlisted — safe to use as an identifier.
      const rows = await sql.query(
        `select *, rank() over (order by ${sort} desc, updated_at asc, user_id asc) as rank
         from leaderboard
         order by ${sort} desc, updated_at asc, user_id asc`,
      );
      const entries = rows.map((row) => rowToEntry(row, Number(row.rank)));
      const limit = resolveLimit(opts.limit);
      const me = opts.userId ? entries.find((row) => row.user_id === opts.userId) ?? null : null;
      return {
        sort,
        limit,
        total_players: entries.length,
        entries: entries.slice(0, limit),
        me,
      };
    },
  };
}
