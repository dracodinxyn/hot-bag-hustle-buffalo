/**
 * Better Auth catch-all: /api/auth/*
 *   POST /api/auth/sign-up/email
 *   POST /api/auth/sign-in/email
 *   POST /api/auth/sign-out
 *   GET  /api/auth/get-session
 *   POST /api/auth/forget-password  (request-password-reset)
 *   POST /api/auth/reset-password
 *   GET  /api/auth/callback/google
 *
 * bodyParser is disabled so Better Auth can read the raw request body.
 */
import { toNodeHandler } from "better-auth/node";
import { getAuth } from "../../src/lib/auth.ts";
import { authGuardEnabled, authGuardKey, authRouteRule } from "../../src/lib/auth-guard.ts";
import { getSql } from "../../src/lib/db.ts";
import { apiError } from "../../src/lib/errors.ts";
import { json, requestHeaders, type NodeReq, type NodeRes } from "../../src/lib/http.ts";
import { clientIp, createSqlRateLimiter, rateLimitHeaders } from "../../src/lib/rate-limit.ts";

export const config = { api: { bodyParser: false } };

let handler: ReturnType<typeof toNodeHandler> | null = null;

export default async function authRoutes(req: Parameters<ReturnType<typeof toNodeHandler>>[0], res: Parameters<ReturnType<typeof toNodeHandler>>[1]) {
  // Per-IP guard on sign-up / sign-in / password reset (in addition to Better Auth's own limits).
  const route = authRouteRule(req.method ?? "GET", req.url ?? "/");
  if (route && authGuardEnabled()) {
    const ip = clientIp(requestHeaders(req as NodeReq));
    const decision = await createSqlRateLimiter(await getSql(), route.rule).hit(authGuardKey(route, ip));
    if (!decision.ok) {
      const e = apiError("AUTH_RATE_LIMITED", { retry_after_seconds: Math.ceil(decision.retryAfterMs / 1000) });
      json(res as NodeRes, e.status, e.body, rateLimitHeaders(decision, route.rule));
      return;
    }
  }
  handler ??= toNodeHandler(getAuth());
  return handler(req, res);
}
