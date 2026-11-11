/**
 * Dependency-injected request handlers for the game API. api/*.ts wire these
 * to Neon + Better Auth; tests wire them to memory/PGlite + a fake session.
 */
import { type ErrorCode, apiError } from "./errors.ts";
import { type NodeReq, type NodeRes, type SessionUser, json, method, queryParam, readJsonBody, requestHeaders } from "./http.ts";
import { type SnapshotBackend, readSnapshot, viewLeaderboard, viewerKey } from "./lazy-leaderboard.ts";
import { RATE_LIMITS, type RateLimitDecision, type RateLimitRule, type RateLimiter, clientIp, rateLimitHeaders } from "./rate-limit.ts";
import { type ScoreRepo, submitScore } from "./scores.ts";

export type HandlerDeps = {
  /** Server-side session validation (Better Auth getSession in prod). */
  getUser(req: NodeReq): Promise<SessionUser | null>;
  scores: ScoreRepo;
  snapshot: SnapshotBackend;
  limiter(rule: RateLimitRule): RateLimiter;
  now(): number;
  log?(err: unknown): void;
};

type DepsSource = HandlerDeps | (() => HandlerDeps | Promise<HandlerDeps>);
const resolve = async (d: DepsSource) => (typeof d === "function" ? d() : d);

function sendError(res: NodeRes, code: ErrorCode, extra: Parameters<typeof apiError>[1] = {}, headers?: Record<string, string>) {
  const e = apiError(code, extra);
  json(res, e.status, e.body, headers);
}

function sendLimited(res: NodeRes, code: ErrorCode, d: RateLimitDecision, rule: RateLimitRule) {
  const retry = d.ok ? 0 : Math.ceil(d.retryAfterMs / 1000);
  sendError(res, code, { retry_after_seconds: retry }, rateLimitHeaders(d, rule));
}

/** POST /api/scores — session required, rate-limited per IP and per user, server-validated. */
export function createScoresHandler(depsSource: DepsSource) {
  return async function scoresHandler(req: NodeReq, res: NodeRes): Promise<void> {
    if (method(req) !== "POST") return sendError(res, "METHOD_NOT_ALLOWED", {}, { allow: "POST" });
    let deps: HandlerDeps | undefined;
    try {
      deps = await resolve(depsSource);
      const ip = clientIp(requestHeaders(req));
      const ipDecision = await deps.limiter(RATE_LIMITS.statsIp).hit(`stats:ip:${ip}`, { now: deps.now() });
      if (!ipDecision.ok) return sendLimited(res, "RATE_LIMITED", ipDecision, RATE_LIMITS.statsIp);

      const user = await deps.getUser(req);
      if (!user) return sendError(res, "NOT_SIGNED_IN");

      const userDecision = await deps.limiter(RATE_LIMITS.statsUser).hit(`stats:user:${user.id}`, { now: deps.now() });
      if (!userDecision.ok) return sendLimited(res, "RATE_LIMITED", userDecision, RATE_LIMITS.statsUser);

      let body: unknown;
      try {
        body = await readJsonBody(req);
      } catch (e) {
        return sendError(res, e instanceof Error && /too large/.test(e.message) ? "PAYLOAD_TOO_LARGE" : "BAD_JSON");
      }

      const nowMs = deps.now();
      const outcome = await submitScore({ repo: deps.scores, userId: user.id, fallbackName: user.name, body, nowMs });
      if (!outcome.ok) return json(res, outcome.status, outcome.body, rateLimitHeaders(userDecision, RATE_LIMITS.statsUser));

      // Rank comes from the (possibly stale) snapshot. Submitting NEVER recomputes it.
      const snap = await readSnapshot({ backend: deps.snapshot, limit: 1, userId: user.id, nowMs });
      json(
        res,
        200,
        { ...outcome.body, snapshot_rank: snap.me?.rank ?? null, snapshot_computed_at: snap.computed_at },
        rateLimitHeaders(userDecision, RATE_LIMITS.statsUser),
      );
    } catch (err) {
      deps?.log?.(err);
      sendError(res, "SERVER_ERROR");
    }
  };
}

/** GET /api/leaderboard?sort=wealth|drivers|cars|miles|cash|rate|missions&limit=N — lazy snapshot. */
export function createLeaderboardHandler(depsSource: DepsSource) {
  return async function leaderboardHandler(req: NodeReq, res: NodeRes): Promise<void> {
    if (method(req) !== "GET") return sendError(res, "METHOD_NOT_ALLOWED", {}, { allow: "GET" });
    let deps: HandlerDeps | undefined;
    try {
      deps = await resolve(depsSource);
      const ip = clientIp(requestHeaders(req));
      const view = await deps.limiter(RATE_LIMITS.leaderboardViewIp).hit(`lb-view:ip:${ip}`, { now: deps.now() });
      if (!view.ok) return sendLimited(res, "RATE_LIMITED", view, RATE_LIMITS.leaderboardViewIp);

      const user = await deps.getUser(req).catch(() => null);
      const result = await viewLeaderboard({
        backend: deps.snapshot,
        viewerLimiter: deps.limiter(RATE_LIMITS.leaderboardRefreshViewer),
        viewerKey: viewerKey(user, ip),
        sort: queryParam(req, "sort"),
        limit: queryParam(req, "limit"),
        userId: user?.id ?? null,
        nowMs: deps.now(),
        onError: deps.log,
      });
      json(res, 200, result);
    } catch (err) {
      deps?.log?.(err);
      sendError(res, "SERVER_ERROR");
    }
  };
}
