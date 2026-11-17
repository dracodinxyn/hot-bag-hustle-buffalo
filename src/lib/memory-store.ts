import { applyUpsert, buildList, type LeaderboardEntry, type LeaderboardStore } from "./store.ts";

/** In-memory adapter used by unit tests (no database required). */
export function createMemoryLeaderboardStore(): LeaderboardStore {
  const rows = new Map<string, LeaderboardEntry>();

  const getByUserId = async (userId: string) => rows.get(userId) ?? null;

  return {
    getByUserId,
    async upsert(input) {
      const current = rows.get(input.userId) ?? null;
      return applyUpsert(current, input, async (entry) => {
        rows.set(entry.user_id, entry);
        return entry;
      });
    },
    async list(opts) {
      return buildList([...rows.values()], opts);
    },
  };
}

// ---------------------------------------------------------------------------
// In-memory score repo + lazy snapshot backend sharing one set of live rows.
// Mirrors the SQL semantics (per-user lock, atomic refresh claim) for tests.
// ---------------------------------------------------------------------------
import { STAT_COLUMNS, type StatColumn } from "./bounds.ts";
import type { SnapshotBackend, SnapshotEntry } from "./lazy-leaderboard.ts";
import type { ScoreRepo, StoredPlayer } from "./scores.ts";

export type MemoryGameDb = {
  live: Map<string, StoredPlayer>;
  scores: ScoreRepo;
  snapshot: SnapshotBackend;
  stats: { rebuilds: number };
};

export function createMemoryGameDb(opts: { rebuildDelayMs?: number } = {}): MemoryGameDb {
  const live = new Map<string, StoredPlayer>();
  const locks = new Map<string, Promise<unknown>>();
  const counters = { rebuilds: 0 };
  let snapRows: Array<SnapshotEntry & { ranks: Record<StatColumn, number> }> = [];
  const meta = { computedAtMs: null as number | null, totalPlayers: 0, generation: 0, lockUntilMs: null as number | null };

  const scores: ScoreRepo = {
    async withPlayer(userId, fn) {
      const prior = locks.get(userId) ?? Promise.resolve();
      const run = prior.catch(() => undefined).then(() =>
        fn(live.get(userId) ? { ...live.get(userId)! } : null, async (row) => {
          live.set(userId, { ...row });
        }),
      );
      locks.set(userId, run);
      return run;
    },
  };

  const snapshot: SnapshotBackend = {
    async readMeta() {
      return { computedAtMs: meta.computedAtMs, totalPlayers: meta.totalPlayers, generation: meta.generation };
    },
    async tryClaimRefresh(nowMs, ttlMs, lockMs) {
      const stale = meta.computedAtMs == null || nowMs - meta.computedAtMs >= ttlMs;
      const unlocked = meta.lockUntilMs == null || meta.lockUntilMs <= nowMs;
      if (!stale || !unlocked) return false;
      meta.lockUntilMs = nowMs + lockMs;
      return true;
    },
    async rebuild(nowMs) {
      counters.rebuilds += 1;
      const rows = [...live.values()].filter((r) => !r.cheated).map((r) => {
        const e = { user_id: r.user_id, display_name: r.display_name, updated_at: new Date(r.updated_at_ms).toISOString(), rank: 0 } as SnapshotEntry;
        for (const c of STAT_COLUMNS) e[c] = r[c];
        return { ...e, ranks: {} as Record<StatColumn, number>, _t: r.updated_at_ms };
      });
      for (const c of STAT_COLUMNS) {
        [...rows]
          .sort((a, b) => b[c] - a[c] || a._t - b._t || (a.user_id < b.user_id ? -1 : a.user_id > b.user_id ? 1 : 0))
          .forEach((row, i) => {
            row.ranks[c] = i + 1;
          });
      }
      if (opts.rebuildDelayMs) await new Promise((r) => setTimeout(r, opts.rebuildDelayMs));
      snapRows = rows.map(({ _t, ...rest }) => rest);
      meta.computedAtMs = nowMs;
      meta.totalPlayers = snapRows.length;
      meta.generation += 1;
      meta.lockUntilMs = null;
    },
    async releaseClaim() {
      meta.lockUntilMs = null;
    },
    async readPage(sort, limit) {
      return [...snapRows]
        .sort((a, b) => a.ranks[sort] - b.ranks[sort])
        .slice(0, limit)
        .map(({ ranks, ...e }) => ({ ...e, rank: ranks[sort] }));
    },
    async readEntry(userId, sort) {
      const row = snapRows.find((r) => r.user_id === userId);
      if (!row) return null;
      const { ranks, ...e } = row;
      return { ...e, rank: ranks[sort] };
    },
    async playerCheated(userId) {
      return Boolean(live.get(userId)?.cheated);
    },
  };

  return { live, scores, snapshot, stats: counters };
}
