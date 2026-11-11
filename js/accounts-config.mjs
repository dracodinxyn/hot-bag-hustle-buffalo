/**
 * Launch flags and tunables for the accounts UI.
 * Google stays hidden unless BOTH this flag and /api/auth-options.google are true.
 */
export const ACCOUNTS_CONFIG = Object.freeze({
  /** Google sign-in is OFF at launch. Do not flip this until Google creds are live. */
  showGoogleSignIn: false,
  /** Same-origin after the backend is merged into the game deploy. */
  apiBaseUrl: "",
  /** How often a signed-in client posts getLeaderboardStats(). */
  submitIntervalMs: 60_000,
  /** Cap for exponential backoff after score-submit errors. */
  maxBackoffMs: 5 * 60_000,
  /** First backoff step. */
  initialBackoffMs: 2_000,
  /** Quiet retry after a growth / plausibility reject (server limits grow with time). */
  growthRetryMs: 5 * 60_000,
  impossibleRetryMs: 15 * 60_000,
  backwardsRetryMs: 10 * 60_000,
  /** Leaderboard page size (backend clamps to 1..100). */
  leaderboardLimit: 100,
  defaultSort: "total_wealth",
  /** localStorage flag used by hbh-auth.js playAsGuest(). */
  guestKey: "hbh.playAsGuest",
  /** The game save key. This module must never remove or overwrite it. */
  saveKey: "hbh2",
});

export function shouldShowGoogleButton(config, options) {
  return Boolean(config?.showGoogleSignIn) && Boolean(options?.google);
}
