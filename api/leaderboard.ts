/**
 * GET /api/leaderboard?sort=wealth|drivers|cars|miles|cash|rate|missions&limit=50
 * (full column names like total_wealth also accepted; default = total wealth).
 *
 * Served from a stored snapshot that only recomputes when viewed AND older than
 * 5 minutes, at most once per viewer per 5 minutes. See src/lib/lazy-leaderboard.ts.
 */
import { productionDeps } from "../src/lib/deps.ts";
import { createLeaderboardHandler } from "../src/lib/handlers.ts";

export default createLeaderboardHandler(productionDeps);
