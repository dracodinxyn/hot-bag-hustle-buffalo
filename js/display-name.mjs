/**
 * Display-name rules for sign-up: 3–20 visible characters, light profanity filter.
 * Server still re-sanitizes (max 32); this is the player-facing gate.
 */

export const DISPLAY_NAME_MIN = 3;
export const DISPLAY_NAME_MAX = 20;

/** Whole-word, case-insensitive. Kept short and obvious on purpose. */
const BLOCKED = Object.freeze([
  "fuck", "fucker", "fucking", "shit", "shitty", "bitch", "cunt", "asshole",
  "dick", "cock", "pussy", "slut", "whore", "nigger", "nigga", "faggot", "fag",
  "retard", "retarded", "rape", "rapist", "nazi", "kike", "spic", "chink",
  "porno", "porn", "xxx", "pedophile", "pedo",
]);

const BLOCKED_RE = new RegExp(`(?:^|[^a-z0-9])(?:${BLOCKED.join("|")})(?:[^a-z0-9]|$)`, "i");

const ALLOWED_RE = /^[\p{L}\p{N}][\p{L}\p{N} .'\-]*$/u;

export const NAME_ERRORS = Object.freeze({
  required: "Gotta put a name on the badge, hun. 3 to 20 characters.",
  tooShort: "That's shorter than a Buffalo winter daydream. Need at least 3 characters.",
  tooLong: "Even the 33 merge can't handle a name that long. Keep it to 20 characters.",
  chars: "Letters, numbers, spaces, hyphens, or an apostrophe. No wing-sauce hieroglyphs.",
  profanity: "Deb says that name wouldn't make it past the church potluck. Try another.",
});

/**
 * @param {unknown} raw
 * @returns {{ ok: true, name: string } | { ok: false, message: string, reason: string }}
 */
export function validateDisplayName(raw) {
  if (typeof raw !== "string") {
    return { ok: false, reason: "required", message: NAME_ERRORS.required };
  }
  const name = raw.replace(/\s+/g, " ").trim();
  if (!name) return { ok: false, reason: "required", message: NAME_ERRORS.required };
  if (name.length < DISPLAY_NAME_MIN) {
    return { ok: false, reason: "tooShort", message: NAME_ERRORS.tooShort };
  }
  if (name.length > DISPLAY_NAME_MAX) {
    return { ok: false, reason: "tooLong", message: NAME_ERRORS.tooLong };
  }
  if (!ALLOWED_RE.test(name)) {
    return { ok: false, reason: "chars", message: NAME_ERRORS.chars };
  }
  if (BLOCKED_RE.test(name.toLowerCase())) {
    return { ok: false, reason: "profanity", message: NAME_ERRORS.profanity };
  }
  return { ok: true, name };
}

/** Lightweight check used by tests and the UI live-preview. */
export function isBlockedName(raw) {
  return typeof raw === "string" && BLOCKED_RE.test(raw.replace(/\s+/g, " ").trim().toLowerCase());
}
