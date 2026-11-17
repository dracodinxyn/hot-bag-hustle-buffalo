/**
 * LAZY leaderboard (Dean's rule).
 *
 * - The public board is a stored, pre-ranked snapshot (all sortable stats +
 *   a rank per sort), never a live query.
 * - It only recomputes when someone VIEWS it and the snapshot is older than
 *   SNAPSHOT_TTL_MS (5 min). Nobody looking → nothing recomputes, ever.
 * - A given viewer (session user, else IP) can trigger at most one recompute
 *   per VIEWER_REFRESH_WINDOW_MS (5 min). Over the limit → served stale.
 * - Exactly one request recomputes: it must win a conditional UPDATE on the
 *   meta row (stale AND not locked). Losers serve the previous snapshot.
 *   A crashed refresher's lock expires after REFRESH_LOCK_MS.
 * - Score submits never call into this module's refresh path.
 */
import { DEFAULT_SORT, STAT_COLUMNS, type PlayerStats, type StatColumn, resolveLimit, resolveSortParam } from "./bounds.ts";
import { CHEATED_EXCLUSION_NOTE } from "./cheated.ts";
import type { RateLimiter } from "./rate-limit.ts";
import type { Sql } from "./sql.ts";
import { toIso } from "./store.ts";

export { CHEATED_EXCLUSION_NOTE };

export const SNAPSHOT_TTL_MS = 5 * 60_000;
export const VIEWER_REFRESH_WINDOW_MS = 5 * 60_000;
export const REFRESH_LOCK_MS = 30_000;

export type SnapshotEntry = PlayerStats & {
  user_id: string;
  display_name: string;
  updated_at: string;
  rank: number;
};

export type SnapshotMeta = { computedAtMs: number | null; totalPlayers: number; generation: number };

export interface SnapshotBackend {
  readMeta(): Promise<SnapshotMeta>;
  /** Atomically claim the refresh: succeeds only if stale (or never computed) AND not locked. */
  tryClaimRefresh(nowMs: number, ttlMs: number, lockMs: number): Promise<boolean>;
  /** Copy live rows into the snapshot, set computed_at = now, clear the lock. */
  rebuild(nowMs: number): Promise<void>;
  /** Drop the lock without rebuilding (after an error). */
  releaseClaim(): Promise<void>;
  readPage(sort: StatColumn, limit: number): Promise<SnapshotEntry[]>;
  readEntry(userId: string, sort: StatColumn): Promise<SnapshotEntry | null>;
  /** Live-row flag (not the snapshot). Cheated players are omitted from ranks. */
  playerCheated(userId: string): Promise<boolean>;
}

export type RefreshOutcome = "fresh" | "refreshed" | "viewer_cooldown" | "in_progress" | "failed";

export type LeaderboardView = {
  ok: true;
  sort: StatColumn;
  limit: number;
  computed_at: string | null;
  next_refresh_after: string | null;
  stale: boolean;
  refresh: RefreshOutcome;
  total_players: number;
  entries: SnapshotEntry[];
  me: SnapshotEntry | null;
  /** Comedy note for a cheated viewer; null for everyone else. */
  me_note: string | null;
  columns: readonly StatColumn[];
};

export function viewerKey(user: { id: string } | null, ip: string): string {
  return user ? `lb-refresh:user:${user.id}` : `lb-refresh:ip:${ip}`;
}

function isStale(meta: SnapshotMeta, nowMs: number, ttlMs: number): boolean {
  return meta.computedAtMs == null || nowMs - meta.computedAtMs >= ttlMs;
}

/** GET /api/leaderboard core. The only code path that may recompute the snapshot. */
export async function viewLeaderboard(opts: {
  backend: SnapshotBackend;
  viewerLimiter: RateLimiter;
  viewerKey: string;
  sort?: unknown;
  limit?: unknown;
  userId?: string | null;
  nowMs: number;
  ttlMs?: number;
  onError?: (err: unknown) => void;
}): Promise<LeaderboardView> {
  const ttl = opts.ttlMs ?? SNAPSHOT_TTL_MS;
  const sort = resolveSortParam(opts.sort ?? DEFAULT_SORT);
  const limit = resolveLimit(opts.limit);

  let meta = await opts.backend.readMeta();
  let refresh: RefreshOutcome = "fresh";
  if (isStale(meta, opts.nowMs, ttl)) {
    const allowed = await opts.viewerLimiter.hit(opts.viewerKey, { now: opts.nowMs });
    if (!allowed.ok) {
      refresh = "viewer_cooldown";
    } else if (await opts.backend.tryClaimRefresh(opts.nowMs, ttl, REFRESH_LOCK_MS)) {
      try {
        await opts.backend.rebuild(opts.nowMs);
        refresh = "refreshed";
      } catch (err) {
        refresh = "failed";
        opts.onError?.(err);
        await opts.backend.releaseClaim().catch(() => undefined);
      }
      meta = await opts.backend.readMeta();
    } else {
      refresh = "in_progress";
    }
  }
  return readView(opts.backend, meta, sort, limit, opts.userId ?? null, opts.nowMs, ttl, refresh);
}

/** Read-only snapshot access (session/score responses). Never refreshes. */
export async function readSnapshot(opts: {
  backend: SnapshotBackend;
  sort?: unknown;
  limit?: unknown;
  userId?: string | null;
  nowMs: number;
}): Promise<LeaderboardView> {
  const sort = resolveSortParam(opts.sort ?? DEFAULT_SORT);
  const limit = resolveLimit(opts.limit);
  const meta = await opts.backend.readMeta();
  return readView(opts.backend, meta, sort, limit, opts.userId ?? null, opts.nowMs, SNAPSHOT_TTL_MS, isStale(meta, opts.nowMs, SNAPSHOT_TTL_MS) ? "in_progress" : "fresh");
}

async function readView(
  backend: SnapshotBackend,
  meta: SnapshotMeta,
  sort: StatColumn,
  limit: number,
  userId: string | null,
  nowMs: number,
  ttl: number,
  refresh: RefreshOutcome,
): Promise<LeaderboardView> {
  const cheated = userId ? await backend.playerCheated(userId) : false;
  const [entries, me] = await Promise.all([
    meta.computedAtMs == null ? Promise.resolve([]) : backend.readPage(sort, limit),
    cheated || meta.computedAtMs == null || !userId ? Promise.resolve(null) : backend.readEntry(userId, sort),
  ]);
  return {
    ok: true,
    sort,
    limit,
    computed_at: meta.computedAtMs == null ? null : new Date(meta.computedAtMs).toISOString(),
    next_refresh_after: meta.computedAtMs == null ? null : new Date(meta.computedAtMs + ttl).toISOString(),
    stale: isStale(meta, nowMs, ttl),
    refresh,
    total_players: meta.totalPlayers,
    entries,
    me,
    me_note: cheated ? CHEATED_EXCLUSION_NOTE : null,
    columns: STAT_COLUMNS,
  };
}

// ---------------------------------------------------------------------------
// SQL backend (Neon in prod, PGlite in tests)
// ---------------------------------------------------------------------------

const rankCol = (sort: StatColumn) => `rank_${sort}`; // sort is allowlisted

function snapshotRow(row: Record<string, unknown>, sort: StatColumn): SnapshotEntry {
  const out = {
    user_id: String(row.user_id),
    display_name: String(row.display_name),
    updated_at: toIso(row.updated_at as Date | string),
    rank: Number(row[rankCol(sort)]),
  } as SnapshotEntry;
  for (const c of STAT_COLUMNS) out[c] = Number(row[c]);
  return out;
}

const PUBLIC_COLS = ["user_id", "display_name", ...STAT_COLUMNS, "updated_at"].join(", ");

export function createSqlSnapshotBackend(sql: Sql): SnapshotBackend {
  return {
    async readMeta() {
      const rows = await sql.query<{ computed_at: Date | string | null; total_players: number; generation: number | string }>(
        "select computed_at, total_players, generation from leaderboard_snapshot_meta where id = 1",
      );
      const r = rows[0];
      return {
        computedAtMs: r?.computed_at == null ? null : new Date(r.computed_at).getTime(),
        totalPlayers: Number(r?.total_players ?? 0),
        generation: Number(r?.generation ?? 0),
      };
    },
    async tryClaimRefresh(nowMs, ttlMs, lockMs) {
      // Row-level lock on the single meta row serializes concurrent claimers;
      // under READ COMMITTED the loser re-checks the WHERE and gets 0 rows.
      const rows = await sql.query(
        `update leaderboard_snapshot_meta
            set refresh_lock_until = to_timestamp(($1::double precision + $3::double precision) / 1000.0)
          where id = 1
            and (computed_at is null or computed_at <= to_timestamp(($1::double precision - $2::double precision) / 1000.0))
            and (refresh_lock_until is null or refresh_lock_until <= to_timestamp($1::double precision / 1000.0))
          returning id`,
        [nowMs, ttlMs, lockMs],
      );
      return rows.length === 1;
    },
    async rebuild(nowMs) {
      const ranks = STAT_COLUMNS.map((c) => `row_number() over (order by ${c} desc, updated_at asc, user_id asc) as rank_${c}`).join(",\n");
      await sql.tx(async (tx) => {
        await tx.query("delete from leaderboard_snapshot");
        await tx.query(
          `insert into leaderboard_snapshot (${PUBLIC_COLS}, ${STAT_COLUMNS.map(rankCol).join(", ")})
           select ${PUBLIC_COLS},
           ${ranks}
           from leaderboard
           where not cheated`,
        );
        await tx.query(
          `update leaderboard_snapshot_meta
              set computed_at = to_timestamp($1::double precision / 1000.0),
                  total_players = (select count(*) from leaderboard_snapshot),
                  generation = generation + 1,
                  refresh_lock_until = null
            where id = 1`,
          [nowMs],
        );
      });
    },
    async releaseClaim() {
      await sql.query("update leaderboard_snapshot_meta set refresh_lock_until = null where id = 1");
    },
    async readPage(sort, limit) {
      const rows = await sql.query(
        `select ${PUBLIC_COLS}, ${rankCol(sort)} from leaderboard_snapshot order by ${rankCol(sort)} asc limit $1`,
        [limit],
      );
      return rows.map((r) => snapshotRow(r, sort));
    },
    async readEntry(userId, sort) {
      const rows = await sql.query(`select ${PUBLIC_COLS}, ${rankCol(sort)} from leaderboard_snapshot where user_id = $1`, [userId]);
      return rows[0] ? snapshotRow(rows[0], sort) : null;
    },
    async playerCheated(userId) {
      const rows = await sql.query<{ cheated: boolean }>("select cheated from leaderboard where user_id = $1", [userId]);
      return Boolean(rows[0]?.cheated);
    },
  };
}
