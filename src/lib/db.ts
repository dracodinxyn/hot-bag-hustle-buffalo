/**
 * Database access for the leaderboard API.
 *
 * Production: Neon via @neondatabase/serverless (WebSocket on *.neon.tech,
 * same approach as Pinvela) plus a Kysely instance for typed queries later.
 * Tests: wrap PGlite or the memory store — see test/helpers.ts.
 */
import { Kysely, PostgresDialect, type Generated } from "kysely";
import { env, isProduction } from "./env.ts";
import { isNeonWebSocketUrl, type Sql } from "./sql.ts";

export type LeaderboardTable = {
  user_id: string;
  display_name: string;
  total_wealth: number;
  total_cash_earned: number;
  miles_driven: number;
  drivers_count: number;
  cars_count: number;
  current_rate: number;
  missions_completed: number;
  play_time_seconds: number;
  submits_count: number;
  last_reset_at: Date | null;
  cheated: Generated<boolean>;
  updated_at: Generated<Date>;
};

export type Database = {
  leaderboard: LeaderboardTable;
};

export function databaseUrl(): string | undefined {
  return env("DATABASE_URL");
}

type PoolLike = {
  query: (text: string, params?: unknown[]) => Promise<{ rows: unknown[] }>;
  connect: () => Promise<{
    query: (text: string, params?: unknown[]) => Promise<{ rows: unknown[] }>;
    release: () => void;
  }>;
};

const globalRef = globalThis as typeof globalThis & {
  __hbhPool__?: Promise<PoolLike>;
  __hbhSql__?: Promise<Sql>;
  __hbhKysely__?: Promise<Kysely<Database>>;
};

async function createPool(url: string): Promise<PoolLike> {
  const useWs = isNeonWebSocketUrl(url);
  if (useWs) {
    const neon = await import("@neondatabase/serverless");
    if (!neon.neonConfig.webSocketConstructor && typeof globalThis.WebSocket === "function") {
      neon.neonConfig.webSocketConstructor = globalThis.WebSocket;
    }
    return new neon.Pool({ connectionString: url }) as unknown as PoolLike;
  }
  const pg = await import("pg" as string).catch(() => null) as { Pool: new (opts: { connectionString: string }) => PoolLike } | null;
  if (pg) return new pg.Pool({ connectionString: url });
  // Fallback: Neon pool also speaks regular Postgres URLs over TLS/TCP in Node.
  const neon = await import("@neondatabase/serverless");
  return new neon.Pool({ connectionString: url }) as unknown as PoolLike;
}

export function requireDatabaseUrl(): string {
  const url = databaseUrl();
  if (!url) {
    throw new Error("DATABASE_URL is not set. Provision a Neon database and set it in the environment.");
  }
  return url;
}

export async function getPool(): Promise<PoolLike> {
  const url = requireDatabaseUrl();
  globalRef.__hbhPool__ ??= createPool(url).catch((err) => {
    globalRef.__hbhPool__ = undefined;
    throw err;
  });
  return globalRef.__hbhPool__;
}

export function poolToSql(pool: PoolLike): Sql {
  const run = async <T>(client: { query: PoolLike["query"] }, text: string, params: unknown[] = []): Promise<T[]> => {
    const res = await client.query(text, params);
    return res.rows as T[];
  };
  const sql: Sql = {
    query: <T = Record<string, unknown>>(text: string, params?: unknown[]) => run<T>(pool, text, params),
    tx: async <T>(fn: (sql: Sql) => Promise<T>): Promise<T> => {
      const client = await pool.connect();
      try {
        await client.query("begin");
        const out = await fn({
          query: <R = Record<string, unknown>>(text: string, params?: unknown[]) => run<R>(client, text, params),
          tx: (inner) => inner(sql),
        });
        await client.query("commit");
        return out;
      } catch (err) {
        await client.query("rollback").catch(() => undefined);
        throw err;
      } finally {
        client.release();
      }
    },
  };
  return sql;
}

export async function getSql(): Promise<Sql> {
  globalRef.__hbhSql__ ??= getPool().then(poolToSql).catch((err) => {
    globalRef.__hbhSql__ = undefined;
    throw err;
  });
  return globalRef.__hbhSql__;
}

export async function getKysely(): Promise<Kysely<Database>> {
  globalRef.__hbhKysely__ ??= (async () => {
    const pool = await getPool();
    return new Kysely<Database>({
      dialect: new PostgresDialect({ pool: pool as never }),
    });
  })().catch((err) => {
    globalRef.__hbhKysely__ = undefined;
    throw err;
  });
  return globalRef.__hbhKysely__;
}

/** Production must have DATABASE_URL; local tools can inspect without throwing. */
export function assertLiveConfig(): void {
  if (isProduction() && !databaseUrl()) {
    throw new Error("DATABASE_URL is required in production.");
  }
}
