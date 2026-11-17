/**
 * Sticky cheat flag for the global leaderboard.
 * `cheated` is a top-level POST /api/scores field, not a stat.
 */

export const CHEATED_EXCLUSION_NOTE =
  "You used cheats, so Deb took you off the board. Honest money only, hun.";

/** Accept omitted (treat as false) or a real boolean; reject every other type. */
export function parseCheatedFlag(value: unknown): { ok: true; requested: boolean } | { ok: false } {
  if (value === undefined) return { ok: true, requested: false };
  if (typeof value === "boolean") return { ok: true, requested: value };
  return { ok: false };
}

/** Once true, the flag stays true. The client can never clear it. */
export function stickyCheated(already: boolean | null | undefined, requested: boolean): boolean {
  return Boolean(already) || requested;
}
