/**
 * Per-IP limiter in front of Better Auth's sign-in / sign-up / reset routes.
 * Better Auth has its own DB-backed limits (prod only by default); this guard
 * makes the per-IP rule explicit, testable, and on unless AUTH_RATE_LIMIT=off.
 */
import { env } from "./env.ts";
import { RATE_LIMITS, type RateLimitRule } from "./rate-limit.ts";

export type AuthRouteRule = { name: "sign-up" | "sign-in" | "reset"; rule: RateLimitRule };

export function authRouteRule(method: string, url: string): AuthRouteRule | null {
  if (method.toUpperCase() !== "POST") return null;
  let path: string;
  try {
    path = new URL(url, "http://local").pathname.replace(/\/+$/, "");
  } catch {
    return null;
  }
  if (/\/sign-up\/email$/.test(path)) return { name: "sign-up", rule: RATE_LIMITS.authSignUpIp };
  if (/\/sign-in\/(email|social)$/.test(path)) return { name: "sign-in", rule: RATE_LIMITS.authSignInIp };
  if (/\/(forget-password|request-password-reset|reset-password)$/.test(path)) return { name: "reset", rule: RATE_LIMITS.authResetIp };
  return null;
}

export function authGuardEnabled(read: (k: string) => string | undefined = env): boolean {
  return read("AUTH_RATE_LIMIT") !== "off";
}

export function authGuardKey(route: AuthRouteRule, ip: string): string {
  return `auth:${route.name}:ip:${ip}`;
}
