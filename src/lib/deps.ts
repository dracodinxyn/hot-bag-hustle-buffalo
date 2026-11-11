/** Production wiring: Neon (via getSql) + Better Auth session validation. */
import { getSql } from "./db.ts";
import type { HandlerDeps } from "./handlers.ts";
import { getSessionUser } from "./http.ts";
import { createSqlSnapshotBackend } from "./lazy-leaderboard.ts";
import { type RateLimitRule, createSqlRateLimiter } from "./rate-limit.ts";
import { createSqlScoreRepo } from "./scores.ts";

export async function productionDeps(): Promise<HandlerDeps> {
  const sql = await getSql();
  return {
    getUser: getSessionUser,
    scores: createSqlScoreRepo(sql),
    snapshot: createSqlSnapshotBackend(sql),
    limiter: (rule: RateLimitRule) => createSqlRateLimiter(sql, rule),
    now: () => Date.now(),
    log: (err) => console.error("[hbh-api]", err),
  };
}
