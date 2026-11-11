/**
 * Mom / Deb text that nudges guests to sign in.
 * Drop-in for js/phone.mjs enqueue() — this file does not import the game.
 *
 * Integrator (after the tutorial wraps, once, for guests only):
 *   import { SIGNIN_NUDGE, shouldNudgeGuest } from './phone-nudge.mjs';
 *   if (shouldNudgeGuest({ isGuest: !user, tutorialFinished: !!S.phone?.tut?.finished })) {
 *     enqueue(S, SIGNIN_NUDGE, now);
 *   }
 * The phone action kind is 'signin'; game.mjs should call accounts.openLogin()
 * when the player taps the button.
 */

export const SIGNIN_NUDGE_KEY = "accounts-signin-nudge";

export const SIGNIN_NUDGE_TEXT =
  "Sign in so the leaderboard knows it's you, hun.";

export const SIGNIN_NUDGE = Object.freeze({
  key: SIGNIN_NUDGE_KEY,
  from: "mom",
  text: SIGNIN_NUDGE_TEXT,
  // phone.mjs PRIO.nudge === 1 (not urgent — no buzz-spam)
  priority: 1,
  action: Object.freeze({ kind: "signin", label: "Sign in" }),
  // Once a day if dismissed; the same key also de-dupes in the queue.
  cooldownMs: 24 * 60 * 60 * 1000,
});

/**
 * @param {{ isGuest: boolean, tutorialFinished?: boolean, alreadySignedIn?: boolean }} opts
 */
export function shouldNudgeGuest(opts = {}) {
  if (opts.alreadySignedIn || opts.isGuest === false) return false;
  if (opts.tutorialFinished === false) return false;
  return true;
}
