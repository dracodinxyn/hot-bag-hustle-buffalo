/** Shared helpers for Vercel Node API routes (IncomingMessage / ServerResponse). */
import type { IncomingMessage, ServerResponse } from "node:http";
import { getAuth } from "./auth.ts";

export type NodeReq = IncomingMessage & {
  body?: unknown;
  query?: Record<string, string | string[] | undefined>;
  cookies?: Record<string, string>;
};
export type NodeRes = ServerResponse & {
  status?: (code: number) => NodeRes;
  json?: (body: unknown) => NodeRes;
  send?: (body: unknown) => NodeRes;
};

export function method(req: NodeReq): string {
  return (req.method ?? "GET").toUpperCase();
}

export function requestHeader(req: NodeReq, name: string): string | undefined {
  const raw = req.headers[name.toLowerCase()];
  if (Array.isArray(raw)) return raw[0];
  return raw;
}

export function requestHeaders(req: NodeReq): Headers {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value == null) continue;
    if (Array.isArray(value)) value.forEach((v) => headers.append(key, v));
    else headers.set(key, value);
  }
  return headers;
}

export function json(res: NodeRes, status: number, body: unknown, extraHeaders?: Record<string, string>): void {
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", "no-store");
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) res.setHeader(k, v);
  }
  res.end(JSON.stringify(body));
}

export function readJsonBody(req: NodeReq): Promise<unknown> {
  if (req.body != null && typeof req.body === "object") return Promise.resolve(req.body);
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    const MAX = 64 * 1024;
    req.on("data", (chunk: Buffer | string) => {
      const buf = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
      size += buf.length;
      if (size > MAX) {
        reject(new Error("payload too large"));
        req.destroy();
        return;
      }
      chunks.push(buf);
    });
    req.on("end", () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
      } catch {
        reject(new Error("invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  image?: string | null;
  emailVerified?: boolean;
};

export async function getSessionUser(req: NodeReq): Promise<SessionUser | null> {
  const auth = getAuth();
  const session = await auth.api.getSession({ headers: requestHeaders(req) });
  const user = session?.user;
  if (!user?.id) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    image: user.image,
    emailVerified: user.emailVerified,
  };
}

export function queryParam(req: NodeReq, name: string): string | undefined {
  const q = req.query?.[name];
  if (Array.isArray(q)) return q[0];
  if (typeof q === "string") return q;
  try {
    const host = requestHeader(req, "host") ?? "localhost";
    const proto = requestHeader(req, "x-forwarded-proto") ?? "http";
    const url = new URL(req.url ?? "/", `${proto}://${host}`);
    return url.searchParams.get(name) ?? undefined;
  } catch {
    return undefined;
  }
}
