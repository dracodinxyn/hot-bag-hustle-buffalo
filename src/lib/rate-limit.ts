import type { Sql } from "./sql.ts";

export type RateLimitDecision =
  | { ok: true; remaining: number }
  | { ok: false; retryAfterMs: number; remaining: number };

export interface RateLimiter {
  hit(key: string, opts?: { now?: number }): Promise<RateLimitDecision>;
}

export type RateLimitRule = {
  windowMs: number;
  max: number;
};

export const RATE_LIMITS = {
  /** Signed-in score submissions, per user. */
  statsUser: { windowMs: 60_000, max: 30 },
  /** Score submissions, per IP (shared NAT / school networks stay generous). */
  statsIp: { windowMs: 60_000, max: 60 },
  /** Extra belt-and-suspenders around auth if Better Auth limits are off in dev. */
  authIp: { windowMs: 60_000, max: 40 },
  /** App-level auth guard (api/auth/[...all].ts), per IP, mirrors Better Auth's customRules. */
  authSignUpIp: { windowMs: 600_000, max: 20 },
  authSignInIp: { windowMs: 300_000, max: 40 },
  authResetIp: { windowMs: 3_600_000, max: 10 },
  /** Leaderboard reads per IP (cheap snapshot reads, but still bounded). */
  leaderboardViewIp: { windowMs: 60_000, max: 120 },
  /** A viewer (user, else IP) may force at most ONE snapshot recompute per 5 min. */
  leaderboardRefreshViewer: { windowMs: 300_000, max: 1 },
} as const satisfies Record<string, RateLimitRule>;

export function clientIp(headers: Headers | Record<string, string | string[] | undefined>): string {
  const read = (name: string): string | undefined => {
    if (headers instanceof Headers) return headers.get(name) ?? undefined;
    const value = headers[name] ?? headers[name.toLowerCase()];
    if (Array.isArray(value)) return value[0];
    return value;
  };
  // Vercel sets x-vercel-forwarded-for itself (clients can't spoof it).
  const raw = read("x-vercel-forwarded-for") || read("x-forwarded-for") || read("x-real-ip") || "";
  const first = raw.split(",")[0]?.trim();
  return first || "unknown";
}

type WindowState = { windowStart: number; count: number };

function decide(state: WindowState, rule: RateLimitRule, now: number): { state: WindowState; decision: RateLimitDecision } {
  if (now - state.windowStart >= rule.windowMs) {
    const next = { windowStart: now, count: 1 };
    return { state: next, decision: { ok: true, remaining: rule.max - 1 } };
  }
  const count = state.count + 1;
  const next = { windowStart: state.windowStart, count };
  if (count > rule.max) {
    return {
      state: next,
      decision: { ok: false, remaining: 0, retryAfterMs: Math.max(0, rule.windowMs - (now - state.windowStart)) },
    };
  }
  return { state: next, decision: { ok: true, remaining: Math.max(0, rule.max - count) } };
}

export function createMemoryRateLimiter(rule: RateLimitRule): RateLimiter {
  const map = new Map<string, WindowState>();
  return {
    async hit(key, opts) {
      const now = opts?.now ?? Date.now();
      const current = map.get(key) ?? { windowStart: now, count: 0 };
      const { state, decision } = decide(current, rule, now);
      map.set(key, state);
      return decision;
    },
  };
}

export function createSqlRateLimiter(sql: Sql, rule: RateLimitRule): RateLimiter {
  return {
    async hit(key, opts) {
      const now = opts?.now ?? Date.now();
      return sql.tx(async (tx) => {
        const rows = await tx.query<{ key: string; window_start: Date | string; count: number }>(
          "select key, window_start, count from api_rate_limit where key = $1 for update",
          [key],
        );
        const row = rows[0];
        const current: WindowState = row
          ? { windowStart: new Date(row.window_start).getTime(), count: Number(row.count) }
          : { windowStart: now, count: 0 };
        const { state, decision } = decide(current, rule, now);
        await tx.query(
          `insert into api_rate_limit (key, window_start, count)
           values ($1, to_timestamp($2 / 1000.0), $3)
           on conflict (key) do update set window_start = excluded.window_start, count = excluded.count`,
          [key, state.windowStart, state.count],
        );
        return decision;
      });
    },
  };
}

export function rateLimitHeaders(decision: RateLimitDecision, rule: RateLimitRule): Record<string, string> {
  const headers: Record<string, string> = {
    "X-RateLimit-Limit": String(rule.max),
    "X-RateLimit-Remaining": String(decision.remaining),
  };
  if (!decision.ok) headers["Retry-After"] = String(Math.ceil(decision.retryAfterMs / 1000));
  return headers;
}
