/**
 * Helpers the integrator can copy, plus a testable predicate.
 * The live sw.js in the game is patched as described in patches/sw-accounts.md.
 */

export const ACCOUNTS_SW_FILES = Object.freeze([
  "./js/hbh-auth.js",
  "./js/accounts-config.mjs",
  "./js/accounts-css.mjs",
  "./js/accounts-errors.mjs",
  "./js/accounts-state.mjs",
  "./js/accounts-submit.mjs",
  "./js/accounts-board.mjs",
  "./js/accounts-ui.mjs",
  "./js/display-name.mjs",
  "./js/phone-nudge.mjs",
  "./js/save-safety.mjs",
  "./css/accounts.css",
]);

/** True when the service worker must leave this request alone. */
export function shouldBypassServiceWorker(url) {
  try {
    const u = typeof url === "string" ? new URL(url, "https://example.com") : new URL(url);
    return u.pathname === "/api" || u.pathname.startsWith("/api/");
  } catch {
    return false;
  }
}
