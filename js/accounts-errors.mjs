/**
 * Map API failures to comedy-first, player-facing copy and a retry policy.
 * Branch on `code`. Never toast the same score error in a tight loop.
 */

export const FORGOT_PASSWORD_COPY =
  "Password reset is coming soon. Deb is looking for the email machine.";

export const AUTH_MESSAGES = Object.freeze({
  INVALID_EMAIL_OR_PASSWORD:
    "That badge doesn't scan. Email or password's off — or you typoed it like a Skyway sign.",
  INVALID_EMAIL: "That email looks like it got run over by a plow. Try again.",
  USER_ALREADY_EXISTS:
    "Someone already clocked in with that email. Sign in, or use a different one.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL:
    "Someone already clocked in with that email. Sign in, or use a different one.",
  PASSWORD_TOO_SHORT: "Passwords need 8 characters. Even a Hatchback has more parts than that.",
  PASSWORD_TOO_LONG: "That's a novel, not a password. Shorten it a little.",
  AUTH_RATE_LIMITED: "Too many tries at the door. Grab a loganberry and come back.",
  RATE_LIMITED: "Whoa, slow down. Even Anchor Bar has a line.",
  INVALID_ORIGIN: "The time clock's confused about which garage you're in. Try again in a minute.",
  NETWORK: "The van slid into a snowbank. Check your connection and we'll dig it out.",
  SERVER_ERROR: "The van slid into a snowbank. We're digging it out.",
});

export const SCORE_MESSAGES = Object.freeze({
  NOT_SIGNED_IN: "No badge, no bags. Sign in to post scores.",
  STAT_WENT_BACKWARDS: "Odometers don't run backwards, even on the 190.",
  GROWTH_TOO_FAST: "Nobody gets that rich that fast, not even selling Sabres tickets.",
  IMPOSSIBLE_STATS: "That math is shakier than a Skyway in a lake-effect gust.",
  NOT_A_NUMBER: "That's not a number, that's a pierogi.",
  NOT_AN_INTEGER: "Half a driver? Nobody hires half a driver.",
  UNKNOWN_FIELD: "We don't deliver that here. Unknown stat.",
  OUT_OF_BOUNDS: "Even the Thruway isn't that long. Number out of range.",
  RATE_LIMITED: "Whoa, slow down. Even Anchor Bar has a line.",
  RESET_TOO_SOON: "You just traded in the whole fleet. Give it an hour.",
  BAD_JSON: "Your order slip is smudged with wing sauce. Try again.",
  PAYLOAD_TOO_LARGE: "That bag won't fit in a Hatchback.",
  STATS_REQUIRED: "You showed up with an empty bag. Bring stats.",
  BAD_STATS: "Those numbers smell like a Bills fan's fantasy draft.",
  SERVER_ERROR: "The van slid into a snowbank. We're digging it out.",
  NETWORK: "The van slid into a snowbank. Check your connection and we'll dig it out.",
});

function pickMessage(table, code, fallback) {
  if (code && table[code]) return table[code];
  return fallback || table.SERVER_ERROR;
}

function codeFrom(result) {
  const data = result?.data;
  if (data && typeof data.code === "string" && data.code) return data.code;
  if (data && typeof data.error === "string" && /^[A-Z_]+$/.test(data.error)) return data.error;
  if (result?.status === 401) return "NOT_SIGNED_IN";
  if (result?.status === 429) return "RATE_LIMITED";
  if (result?.status >= 500) return "SERVER_ERROR";
  if (result?.status === 0 || result?.network) return "NETWORK";
  return "SERVER_ERROR";
}

/**
 * @param {{ ok: boolean, status?: number, data?: any, network?: boolean }} result
 */
export function mapAuthError(result) {
  if (result?.ok) return { ok: true, message: "" };
  const code = codeFrom(result);
  const message = pickMessage(
    AUTH_MESSAGES,
    code,
    typeof result?.data?.message === "string" ? result.data.message : AUTH_MESSAGES.SERVER_ERROR,
  );
  return {
    ok: false,
    code,
    message,
    field: result?.data?.field,
    retryAfterSeconds: result?.data?.retry_after_seconds,
  };
}

/**
 * Score-submit policy: never spam toasts; back off; stop until sign-in on 401.
 * @param {{ ok: boolean, status?: number, data?: any, network?: boolean }} result
 * @param {{ growthRetryMs?: number, impossibleRetryMs?: number, backwardsRetryMs?: number }} [cfg]
 */
export function mapScoreError(result, cfg = {}) {
  if (result?.ok) return { ok: true, code: null, message: "", quiet: true, backoff: false };
  const code = codeFrom(result);
  const serverMsg = typeof result?.data?.message === "string" ? result.data.message : "";
  const message = SCORE_MESSAGES[code] || serverMsg || SCORE_MESSAGES.SERVER_ERROR;
  const retryAfterSeconds = Number(result?.data?.retry_after_seconds);
  const fromHeader = Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0
    ? retryAfterSeconds * 1000
    : null;

  const base = { ok: false, code, message, field: result?.data?.field, quiet: true, backoff: false, toast: false, stopUntilSignedIn: false, retryAfterMs: null, skipRepeatIdentical: false };

  switch (code) {
    case "NOT_SIGNED_IN":
      return { ...base, stopUntilSignedIn: true, toast: false };
    case "RATE_LIMITED":
    case "AUTH_RATE_LIMITED":
      return { ...base, backoff: true, retryAfterMs: fromHeader ?? 60_000 };
    case "GROWTH_TOO_FAST":
      return { ...base, retryAfterMs: fromHeader ?? cfg.growthRetryMs ?? 5 * 60_000 };
    case "IMPOSSIBLE_STATS":
      return { ...base, retryAfterMs: fromHeader ?? cfg.impossibleRetryMs ?? 15 * 60_000 };
    case "STAT_WENT_BACKWARDS":
      return { ...base, retryAfterMs: fromHeader ?? cfg.backwardsRetryMs ?? 10 * 60_000 };
    case "NOT_A_NUMBER":
    case "NOT_AN_INTEGER":
    case "UNKNOWN_FIELD":
    case "OUT_OF_BOUNDS":
    case "BAD_STATS":
    case "BAD_JSON":
    case "STATS_REQUIRED":
    case "PAYLOAD_TOO_LARGE":
      return { ...base, skipRepeatIdentical: true, retryAfterMs: fromHeader ?? 60_000 };
    case "RESET_TOO_SOON":
      return { ...base, retryAfterMs: fromHeader ?? 60 * 60_000 };
    case "NETWORK":
    case "SERVER_ERROR":
    default:
      return { ...base, backoff: true, retryAfterMs: fromHeader };
  }
}

export function formatAuthNetworkError() {
  return { ok: false, code: "NETWORK", message: AUTH_MESSAGES.NETWORK };
}
