/**
 * POST /api/scores — submit the signed-in player's stats.
 * Body: { stats: {...}, play_time_seconds: number, display_name?: string }
 *    or { reset: true } to start a new run (the only way lifetime stats drop).
 * Session required (server-validated), rate-limited per IP + per user,
 * validated + plausibility-checked against server time. Never recomputes the leaderboard.
 */
import { productionDeps } from "../src/lib/deps.ts";
import { createScoresHandler } from "../src/lib/handlers.ts";

export default createScoresHandler(productionDeps);
