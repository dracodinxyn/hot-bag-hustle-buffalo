#!/usr/bin/env node
/**
 * Apply migrations/*.sql to DATABASE_URL in lexical order.
 * Records applied files in _migrations and never re-runs them.
 *
 * Usage:
 *   DATABASE_URL=postgres://... npm run migrate
 *
 * Does not provision a Neon project or invent secrets. If DATABASE_URL is
 * missing, prints setup steps and exits 1.
 */
import { readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const migrationsDir = join(root, "migrations");
const databaseUrl = (process.env.DATABASE_URL ?? "").trim();

if (!databaseUrl) {
  console.error(`DATABASE_URL is not set.

Set up Neon + env before going live (do not commit secrets):

  1. Create a Neon project (https://console.neon.tech) and copy the pooled
     connection string into DATABASE_URL.
  2. Generate a 32+ byte secret:
       node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
     and set BETTER_AUTH_SECRET.
  3. Set BETTER_AUTH_URL / APP_PUBLIC_URL to the game's public origin.
  4. Optionally set GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET, RESEND_API_KEY,
     and Turnstile keys (see .env.example).
  5. Re-run: npm run migrate

This script will not create a database or write secrets for you.
`);
  process.exit(1);
}

const useWs = (() => {
  if ((process.env.PG_DRIVER ?? "").trim() === "pg") return false;
  try {
    const host = new URL(databaseUrl).hostname;
    return host === "neon.tech" || host.endsWith(".neon.tech");
  } catch {
    return false;
  }
})();

const { Pool, neonConfig } = await import("@neondatabase/serverless");
if (useWs && !neonConfig.webSocketConstructor && typeof globalThis.WebSocket === "function") {
  neonConfig.webSocketConstructor = globalThis.WebSocket;
}
const pool = new Pool({ connectionString: databaseUrl });

await pool.query(`
  create table if not exists _migrations (
    name text primary key,
    applied_at timestamptz not null default now()
  )
`);

const doneRows = await pool.query("select name from _migrations");
const done = new Set(doneRows.rows.map((r) => r.name));
const files = (await readdir(migrationsDir))
  .filter((name) => name.endsWith(".sql"))
  .sort();

let applied = 0;
for (const name of files) {
  if (done.has(name)) {
    console.log(`skip  ${name}`);
    continue;
  }
  const sql = await readFile(join(migrationsDir, name), "utf8");
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query(sql);
    await client.query("insert into _migrations (name) values ($1)", [name]);
    await client.query("commit");
    applied += 1;
    console.log(`apply ${name}`);
  } catch (err) {
    await client.query("rollback").catch(() => undefined);
    console.error(`fail  ${name}`);
    throw err;
  } finally {
    client.release();
  }
}

await pool.end();
console.log(`done. applied ${applied} migration(s).`);
