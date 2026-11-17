/**
 * Machine-readable error codes + short, comedy-first player messages.
 * Clients should branch on `code`; `message` is for humans and may change.
 */
export const ERRORS = {
  METHOD_NOT_ALLOWED: { status: 405, message: "Wrong door, pal. That's the loading dock." },
  BAD_JSON: { status: 400, message: "Your order slip is smudged with wing sauce. Try again." },
  PAYLOAD_TOO_LARGE: { status: 413, message: "That bag won't fit in a Hatchback." },
  STATS_REQUIRED: { status: 400, message: "You showed up with an empty bag. Bring stats." },
  BAD_STATS: { status: 400, message: "Those numbers smell like a Bills fan's fantasy draft." },
  UNKNOWN_FIELD: { status: 400, message: "We don't deliver that here. Unknown stat." },
  NOT_A_NUMBER: { status: 400, message: "That's not a number, that's a pierogi." },
  NOT_AN_INTEGER: { status: 400, message: "Half a driver? Nobody hires half a driver." },
  OUT_OF_BOUNDS: { status: 422, message: "Even the Thruway isn't that long. Number out of range." },
  STAT_WENT_BACKWARDS: { status: 409, message: "Odometers don't run backwards, even on the 190." },
  GROWTH_TOO_FAST: { status: 422, message: "Nobody gets that rich that fast, not even selling Sabres tickets." },
  IMPOSSIBLE_STATS: { status: 422, message: "That math is shakier than a Skyway in a lake-effect gust." },
  RESET_TOO_SOON: { status: 429, message: "You just traded in the whole fleet. Give it an hour." },
  CHEATED_NOT_BOOLEAN: { status: 400, message: "Deb only ticks yes or no, hun. That's not a cheat flag." },
  NOT_SIGNED_IN: { status: 401, message: "No badge, no bags. Sign in to post scores." },
  RATE_LIMITED: { status: 429, message: "Whoa, slow down. Even Anchor Bar has a line." },
  AUTH_RATE_LIMITED: { status: 429, message: "Too many tries at the door. Grab a loganberry and come back." },
  SERVER_ERROR: { status: 500, message: "The van slid into a snowbank. We're digging it out." },
} as const;

export type ErrorCode = keyof typeof ERRORS;

export type ApiError = {
  ok: false;
  code: ErrorCode;
  message: string;
  field?: string;
  detail?: string;
  retry_after_seconds?: number;
};

export function apiError(code: ErrorCode, extra: Omit<Partial<ApiError>, "ok" | "code" | "message"> = {}): { status: number; body: ApiError } {
  const def = ERRORS[code];
  const body: ApiError = { ok: false, code, message: def.message };
  if (extra.field !== undefined) body.field = extra.field;
  if (extra.detail !== undefined) body.detail = extra.detail;
  if (extra.retry_after_seconds !== undefined) body.retry_after_seconds = extra.retry_after_seconds;
  return { status: def.status, body };
}
