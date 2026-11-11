/** GET /api/auth-options — which sign-in buttons to show. Never returns secrets. */
import { publicAuthOptions } from "../src/lib/auth.ts";
import { json, method, type NodeReq, type NodeRes } from "../src/lib/http.ts";

export default function authOptionsHandler(req: NodeReq, res: NodeRes) {
  if (method(req) !== "GET") {
    json(res, 405, { error: "Method not allowed" }, { allow: "GET" });
    return;
  }
  json(res, 200, publicAuthOptions());
}
