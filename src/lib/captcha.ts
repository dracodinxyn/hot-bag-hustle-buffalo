/**
 * Optional Cloudflare Turnstile bot check, modeled on Pinvela's captcha module.
 * The whole feature is OFF unless both TURNSTILE_SECRET and TURNSTILE_SITE_KEY are set.
 */

export const CAPTCHA_UNAVAILABLE = "unavailable";
export const CAPTCHA_HEADER = "x-hbh-cap";
export const MAX_TOKEN_CHARS = 4096;

export const CAPTCHA_MESSAGES = {
  bad: "We couldn't confirm you're a person just now. Please try again in a moment.",
  missing: "Please reload the page and try again. A quick bot check didn't run.",
} as const;

export type SiteverifyState = "ok" | "bad" | "missing" | "down";

/**
 * Turn Cloudflare's siteverify answer into one of four states.
 * - ok: passed
 * - bad: token wrong, reused, or expired
 * - missing: no token
 * - down: Cloudflare unreachable or our key is wrong — callers must not lock people out
 */
export function interpretSiteverify(status: number, body: unknown): SiteverifyState {
  if (status >= 500 || status === 429) return "down";
  if (!body || typeof body !== "object") return "down";
  const b = body as { success?: unknown; "error-codes"?: unknown };
  if (b.success === true) return "ok";
  const codes = Array.isArray(b["error-codes"]) ? (b["error-codes"] as unknown[]).map(String) : [];
  if (codes.includes("missing-input-response")) return "missing";
  if (codes.some((c) => c === "invalid-input-response" || c === "timeout-or-duplicate")) return "bad";
  if (codes.length) return "down";
  return b.success === false ? "bad" : "down";
}

export function captchaSiteKey(read: (key: string) => string | undefined = (k) => process.env[k]?.trim() || undefined): string | null {
  return read("TURNSTILE_SITE_KEY") || read("VITE_TURNSTILE_SITE_KEY") || null;
}

export function captchaEnabled(read: (key: string) => string | undefined = (k) => process.env[k]?.trim() || undefined): boolean {
  return Boolean(read("TURNSTILE_SECRET") && captchaSiteKey(read));
}

export type CaptchaVerdict =
  | { allow: true; tight: boolean; why: "off" | "ok" | "down" | "unavailable" }
  | { allow: false; message: string; why: "bad" | "missing" };

export async function captchaGate(
  token: unknown,
  opts: {
    enabled?: boolean;
    verify?: (t: string) => Promise<SiteverifyState>;
  } = {},
): Promise<CaptchaVerdict> {
  const enabled = opts.enabled ?? captchaEnabled();
  if (!enabled) return { allow: true, tight: false, why: "off" };
  const t = typeof token === "string" ? token.trim() : "";
  if (t === CAPTCHA_UNAVAILABLE) return { allow: true, tight: true, why: "unavailable" };
  if (!t) return { allow: false, why: "missing", message: CAPTCHA_MESSAGES.missing };
  if (t.length > MAX_TOKEN_CHARS) return { allow: false, why: "bad", message: CAPTCHA_MESSAGES.bad };
  const verify = opts.verify;
  if (!verify) return { allow: true, tight: true, why: "down" };
  const state = await verify(t);
  if (state === "ok") return { allow: true, tight: false, why: "ok" };
  if (state === "down") return { allow: true, tight: true, why: "down" };
  return { allow: false, why: state, message: state === "missing" ? CAPTCHA_MESSAGES.missing : CAPTCHA_MESSAGES.bad };
}
