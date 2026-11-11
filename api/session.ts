/**
 * GET /api/session — current user (or null) plus their snapshot row and headline rank.
 * Reads the lazy leaderboard snapshot WITHOUT refreshing it (only GET /api/leaderboard refreshes).
 */
import { publicAuthOptions } from "../src/lib/auth.ts";
import { getSql } from "../src/lib/db.ts";
import { getSessionUser, json, method, type NodeReq, type NodeRes } from "../src/lib/http.ts";
import { createSqlSnapshotBackend, readSnapshot } from "../src/lib/lazy-leaderboard.ts";

export default async function sessionHandler(req: NodeReq, res: NodeRes) {
  if (method(req) !== "GET") {
    json(res, 405, { error: "Method not allowed" }, { allow: "GET" });
    return;
  }
  const user = await getSessionUser(req);
  if (!user) {
    json(res, 200, { user: null, entry: null, options: publicAuthOptions() });
    return;
  }
  const snap = await readSnapshot({ backend: createSqlSnapshotBackend(await getSql()), limit: 1, userId: user.id, nowMs: Date.now() });
  json(res, 200, {
    user: { id: user.id, name: user.name, email: user.email, image: user.image },
    entry: snap.me,
    snapshot_computed_at: snap.computed_at,
    options: publicAuthOptions(),
  });
}
