/**
 * POST /api/stats — legacy alias of POST /api/scores (kept so the existing
 * client helper keeps working). Same session check, limits, and validation.
 */
import { productionDeps } from "../src/lib/deps.ts";
import { createScoresHandler } from "../src/lib/handlers.ts";

export default createScoresHandler(productionDeps);
