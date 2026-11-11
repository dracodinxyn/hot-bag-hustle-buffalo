/** Minimal shared SQL surface, satisfied by Neon, node-postgres, and PGlite. */
export interface Sql {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]>;
  tx<T>(fn: (sql: Sql) => Promise<T>): Promise<T>;
}

export function isNeonWebSocketUrl(databaseUrl: string | undefined): boolean {
  if (!databaseUrl) return false;
  if ((process.env.PG_DRIVER ?? "").trim() === "pg") return false;
  try {
    const host = new URL(databaseUrl).hostname;
    return host === "neon.tech" || host.endsWith(".neon.tech");
  } catch {
    return false;
  }
}
